"""Test the personal project and IPA structure using a synthetic app bundle."""
from pathlib import Path
import os
import plistlib
import struct
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zipfile import ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'Scripts'))
from package_bluetooth import package, write_resource
from prepare import write_spec
from check_ipa import inspect_ipa, RESOURCES, STUDIO


class PersonalBuild(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(temp.name)
        for name in ('Info.plist', 'project.yml'):
            Path(name).write_bytes((root / name).read_bytes())
        write_spec(False, True)
        self.info = plistlib.loads(Path('build/Info-Bluetooth.plist').read_bytes())
        self.info.update(DTPlatformName='iphoneos', CFBundleExecutable='StarkChess',
                         CFBundleShortVersionString='1.2', CFBundleVersion='3',
                         CFBundleIdentifier='com.crazegaming1115.starkchess.bt')
        self.app = Path('StarkChess.app')
        (self.app / 'Web').mkdir(parents=True)
        for resource in RESOURCES + STUDIO + ('sight.js',):
            (self.app / 'Web' / resource).write_bytes(b'fixture')
        (self.app / 'StarkChess').write_bytes(b'fixture')
        (self.app / 'StarkChess').chmod(0o755)
        self.output = Path('artifacts/test.ipa')

    def build(self):
        (self.app / 'Info.plist').write_bytes(plistlib.dumps(self.info, fmt=plistlib.FMT_BINARY))
        package(self.app, self.output)

    def test_profiles_stay_separate(self):
        spec = Path('.stark-spec.yml')
        self.assertIn('STARK_BLUETOOTH', spec.read_text())
        self.assertIn('MARKETING_VERSION: "1.2"', spec.read_text())
        self.assertIn('CURRENT_PROJECT_VERSION: "3"', spec.read_text())
        self.assertNotIn('CODE_SIGN_ENTITLEMENTS', spec.read_text())
        self.assertIn('build/Info-Bluetooth.plist', spec.read_text())
        self.assertEqual(self.info['CFBundleDisplayName'], 'Stark Chess BT')
        self.assertEqual(self.info['MWDAT']['Analytics'], {'OptOut': True})
        self.assertEqual(Path('Info.plist').read_bytes(), (root / 'Info.plist').read_bytes())
        write_spec(False)
        self.assertEqual(spec.read_bytes(), (root / 'project.yml').read_bytes())
        with self.assertRaises(SystemExit):
            write_spec(True, True)

    def test_archive(self):
        library = self.app / 'Frameworks' / 'Example.framework' / 'Example'
        library.parent.mkdir(parents=True)
        library.write_bytes(b'fixture')
        library.chmod(0o755)
        (library.parent / 'Info.plist').write_bytes(b'fixture')
        self.build()
        with ZipFile(self.output) as ipa:
            prefix = 'Payload/StarkChess.app/'
            self.assertTrue(all(name.startswith(prefix) for name in ipa.namelist()))
            self.assertIn(prefix + 'Web/engine.js', ipa.namelist())
            for name in ('StarkChess', 'Frameworks/Example.framework/Example'):
                entry = ipa.getinfo(prefix + name)
                self.assertEqual(entry.create_system, 3)
                self.assertTrue(entry.external_attr >> 16 & 0o111)
            for name in ('Web/engine.js', 'Frameworks/Example.framework/Info.plist'):
                self.assertFalse(ipa.getinfo(prefix + name).external_attr >> 16 & 0o111)
            self.assertEqual(plistlib.loads(ipa.read(prefix + 'Info.plist')), self.info)

    def test_mac_read_only_framework_can_be_signed_on_windows(self):
        # Reproduce the 0555 mode on the two SDK binaries in the cloud build,
        # including when these tests run on a Windows filesystem.
        self.output.parent.mkdir(parents=True)
        with ZipFile(self.output, 'w') as archive:
            for name in ('MWDATCamera', 'MWDATCore'):
                folder = self.app / 'Frameworks' / f'{name}.framework'
                folder.mkdir(parents=True)
                for resource in (folder / name, folder / 'Info.plist'):
                    resource.write_bytes(resource.name.encode())
                    entry = ZipInfo('Payload/' + resource.as_posix())
                    entry.create_system = 3
                    entry.external_attr = (0o100555 if resource.name == name else 0o100444) << 16
                    with patch('package_bluetooth.os', SimpleNamespace(name='posix')), \
                            patch.object(ZipInfo, 'from_file', return_value=entry):
                        write_resource(archive, self.app, resource)
        with ZipFile(self.output) as archive:
            self.assertEqual(len(archive.infolist()), 4)
            for entry in archive.infolist():
                resource = Path(entry.filename).name
                self.assertEqual(entry.external_attr >> 16, 0o100444 if resource == 'Info.plist' else 0o100755)
                self.assertEqual(archive.read(entry), resource.encode())

    def test_reject_wrong_platform_wifi_or_secrets(self):
        for key, value in [('DTPlatformName', 'iphonesimulator'), ('NSBonjourServices', []),
                           ('UIBackgroundModes', []), ('CFBundleURLTypes', [])]:
            with self.subTest(key=key), self.assertRaises(SystemExit):
                previous = self.info.copy()
                self.info[key] = value
                self.build()
            self.info = previous
        (self.app / 'embedded.mobileprovision').touch()
        with self.assertRaises(SystemExit):
            self.build()
        self.assertFalse(self.output.exists())

    def test_inspect_download(self):
        # Header fixture only. No executable code or installable app is generated.
        (self.app / 'StarkChess').write_bytes(struct.pack('<8I', 0xfeedfacf, 0x0100000c, 0, 2, 0, 0, 0, 0))
        self.build()
        engine = self.app / 'Web/engine.js'
        self.assertEqual(len(inspect_ipa(self.output, engine)), 64)
        engine.write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'different Stockfish'):
            inspect_ipa(self.output, engine)
        with ZipFile(self.output, 'a') as archive:
            archive.writestr('Payload/StarkChess.app/../surprise', b'')
        with self.assertRaisesRegex(ValueError, 'layout'):
            inspect_ipa(self.output, engine)

    def test_reject_invalid_binary_and_damaged_download(self):
        self.build()
        with self.assertRaisesRegex(ValueError, 'arm64'):
            inspect_ipa(self.output)
        self.output.write_bytes(self.output.read_bytes()[:36])
        with self.assertRaisesRegex(ValueError, 'intact IPA'):
            inspect_ipa(self.output)


if __name__ == '__main__':
    unittest.main()
