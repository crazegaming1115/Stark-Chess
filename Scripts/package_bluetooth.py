"""Package the unsigned device build for the owner's local development signing."""
import os
from pathlib import Path
import plistlib
import sys
from zipfile import ZIP_DEFLATED, ZipFile

from prepare import check


def package(app, output):
    check(app.name == 'StarkChess.app' and app.is_dir(), 'Expected a StarkChess.app device build.')
    info = plistlib.loads((app / 'Info.plist').read_bytes())
    check(info.get('DTPlatformName') == 'iphoneos', 'Expected a physical iPhone build.')
    check(info.get('CFBundleIdentifier') == 'com.crazegaming1115.starkchess.bt',
          'Wrong app target for Bluetooth testing.')
    check(info.get('UISupportedExternalAccessoryProtocols') == ['com.meta.ar.wearable']
          and {'external-accessory', 'bluetooth-central', 'bluetooth-peripheral'}
          <= set(info.get('UIBackgroundModes', [])) and info.get('NSBluetoothAlwaysUsageDescription'),
          'Missing Bluetooth configuration.')
    check('NSBonjourServices' not in info and 'NSLocalNetworkUsageDescription' not in info,
          'Unexpected network configuration.')
    dat = info['MWDAT']
    check(dat.get('AppLinkURLScheme') == 'starkcoach://'
          and any('starkcoach' in entry.get('CFBundleURLSchemes', [])
                  for entry in info.get('CFBundleURLTypes', [])), 'Missing Meta callback.')
    check(dat.get('MetaAppID') == '0' and not dat.get('ClientToken') and not dat.get('TeamID'),
          'Use Meta Developer Mode only.')
    check(not (app / 'embedded.mobileprovision').exists(), 'Expected an unsigned app.')
    check(info.get('CFBundleExecutable') == 'StarkChess' and os.access(app / 'StarkChess', os.X_OK),
          'Missing iPhone executable.')
    for file in ('Web/index.html', 'Web/engine.js', 'Web/vision.js', 'Web/rules.js', 'Web/credits.txt'):
        check((app / file).stat().st_size > 0, 'Missing resource: ' + file)
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix('.partial')
    with ZipFile(temp, 'w', compression=ZIP_DEFLATED) as archive:
        for file in sorted(app.rglob('*')):
            if not file.is_file() or file.name == '.DS_Store':
                continue
            check(app.resolve() in file.resolve().parents, 'Resource outside app bundle.')
            check(file.suffix.lower() not in {'.mobileprovision', '.p8', '.p12', '.pem'},
                  'Unexpected signing file in app bundle.')
            archive.write(file, 'Payload/' + file.relative_to(app.parent).as_posix())
    with ZipFile(temp) as archive:
        check(archive.testzip() is None, 'Corrupt IPA archive.')
    temp.replace(output)
    print(f'Created {output} for local development signing. No TestFlight upload.')


if __name__ == '__main__':
    package(Path(sys.argv[1]), Path('build/personal/StarkChess-Bluetooth.ipa'))
