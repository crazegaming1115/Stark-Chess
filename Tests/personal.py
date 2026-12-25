"""Test the personal project and IPA structure using a synthetic app bundle."""
from pathlib import Path
import os
import plistlib
import sys
import tempfile
import unittest
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'Scripts'))
from package_bluetooth import package
from prepare import write_spec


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
                         CFBundleIdentifier='com.crazegaming1115.starkchess.bt')
        self.app = Path('StarkChess.app')
        (self.app / 'Web').mkdir(parents=True)
        for resource in ('index.html', 'engine.js', 'vision.js', 'rules.js', 'credits.txt'):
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
        self.build()
        with ZipFile(self.output) as ipa:
            prefix = 'Payload/StarkChess.app/'
            self.assertTrue(all(name.startswith(prefix) for name in ipa.namelist()))
            self.assertIn(prefix + 'Web/engine.js', ipa.namelist())
            self.assertTrue(ipa.getinfo(prefix + 'StarkChess').external_attr >> 16 & 0o111)
            self.assertEqual(plistlib.loads(ipa.read(prefix + 'Info.plist')), self.info)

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


if __name__ == '__main__':
    unittest.main()
