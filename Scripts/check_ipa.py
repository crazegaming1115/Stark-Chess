"""Check a Bluetooth development download locally. Never extract, sign or launch it."""
import argparse
import hashlib
from pathlib import Path
import plistlib
import stat
import struct
import zipfile

from package_bluetooth import validate_bluetooth_info

PREFIX = 'Payload/StarkChess.app/'
WEB = Path(__file__).resolve().parents[1] / 'Web'
RESOURCES = ('index.html', 'styles.css', 'art.js', 'rules.js', 'vision.js',
             'coach.js', 'camera.js', 'engine.js', 'credits.txt', 'manrope.woff2')
STUDIO = ('studio.js', 'sessions.js', 'tracking.js')


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def digest_file(stream):
    # Apple's command-line Python can predate hashlib.file_digest (3.11).
    digest = hashlib.sha256()
    for chunk in iter(lambda: stream.read(256 * 1024), b''):
        digest.update(chunk)
    return digest.hexdigest()


def inspect_ipa(path, engine=WEB / 'engine.js'):
    """Validate format and target, not provenance. Accept only your own build."""
    path = Path(path)
    require(path.suffix.lower() == '.ipa', 'Choose the .ipa download under Artifacts.')
    require(0 < path.stat().st_size <= 350 * 1024**2, 'The download is empty or unexpectedly large.')
    try:
        with zipfile.ZipFile(path) as archive:
            files = archive.infolist()
            require(len(files) < 12000 and sum(f.file_size for f in files) <= 768 * 1024**2,
                    'Unexpected archive size.')
            seen = set()
            for f in files:
                name = f.filename
                require(name.startswith(PREFIX) and not f.is_dir()
                        and not set(name.split('/')) & {'', '.', '..'}
                        and '\\' not in name and ':' not in name
                        and name.casefold() not in seen and not stat.S_ISLNK(f.external_attr >> 16),
                        'Unexpected archive layout. Download the original project IPA.')
                seen.add(name.casefold())
                require(not (f.flag_bits & 1) and
                        Path(name).suffix.lower() not in ('.mobileprovision', '.pem', '.p8', '.p12'),
                        'Expected an unsigned Bluetooth development package.')
            plist = archive.getinfo(PREFIX + 'Info.plist')
            require(plist.file_size < 1024**2, 'Unexpected application metadata.')
            info = plistlib.loads(archive.read(plist))
            validate_bluetooth_info(info)
            exe = archive.getinfo(PREFIX + 'StarkChess')
            require(exe.external_attr >> 16 & 0o111, 'The iPhone executable lost its permissions.')
            with archive.open(exe) as stream:
                head = stream.read(32)
            # The personal build targets only modern, physical iPhones.
            require(len(head) == 32 and struct.unpack_from('<II', head) == (0xfeedfacf, 0x0100000c)
                    and struct.unpack_from('<I', head, 12)[0] == 2,
                    'Expected an arm64 Mach-O iPhone app.')
            resources = RESOURCES
            version = info.get('CFBundleShortVersionString')
            if version in ('1.1', '1.2'):
                resources += STUDIO
            if version == '1.2':
                resources += ('sight.js',)
            for name in resources:
                require(archive.getinfo(PREFIX + 'Web/' + name).file_size > 0,
                        'Missing web resource ' + name)
            require(archive.getinfo(PREFIX + 'Web/engine.js').file_size == engine.stat().st_size,
                    'This build has a different Stockfish worker.')
            with archive.open(PREFIX + 'Web/engine.js') as bundled, engine.open('rb') as original:
                require(digest_file(bundled) == digest_file(original),
                        'This build has a different Stockfish worker.')
            require(archive.testzip() is None, 'The download is incomplete or corrupted.')
    except SystemExit as error:
        raise ValueError(str(error)) from None
    except (zipfile.BadZipFile, KeyError, TypeError, AttributeError, EOFError,
            NotImplementedError, plistlib.InvalidFileException) as error:
        raise ValueError('Cannot read the Bluetooth app. Download the intact IPA from your build.') from error
    with path.open('rb') as source:
        return digest_file(source)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ipa', type=Path)
    try:
        digest = inspect_ipa(parser.parse_args().ipa)
    except (OSError, ValueError) as error:
        raise SystemExit(str(error)) from None
    print('Stark Chess BT package checks passed. Use only an artifact from your own build.')
    print('SHA-256', digest)
