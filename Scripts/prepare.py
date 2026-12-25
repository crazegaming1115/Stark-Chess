"""Validate source inputs and derive a signing-specific XcodeGen spec for CI."""
import datetime
import os
from pathlib import Path
import plistlib
import re
import struct
import subprocess
import sys


def check(ok, issue):
    if not ok:
        raise SystemExit(issue)


def validate_tree():
    check(Path('Web/index.html').is_file(), 'Web/index.html is missing. Check the archive layout.')
    check(any(Path('Coach').glob('*.swift')), 'Coach/*.swift was not found. Check the archive layout.')
    with open('Info.plist', 'rb') as f:
        info = plistlib.load(f)
    scheme = info['CFBundleURLTypes'][0]['CFBundleURLSchemes'][0]
    check(info['MWDAT']['AppLinkURLScheme'] == scheme + '://', 'Meta AI callback scheme mismatch.')
    icon = Path('Assets.xcassets/AppIcon.appiconset/Knight.png').read_bytes()
    check(icon[:8] == b'\x89PNG\r\n\x1a\n' and
          struct.unpack('>IIBB', icon[16:26]) == (1024, 1024, 8, 2),
          'Expected a 1024 × 1024 RGB app icon.')


def derive_bundle(profile):
    expiry = profile['ExpirationDate'].replace(tzinfo=datetime.timezone.utc)
    check(expiry > datetime.datetime.now(datetime.timezone.utc), 'Refresh the expired provisioning profile.')
    ent = profile['Entitlements']
    check(not ent.get('get-task-allow') and not profile.get('ProvisionedDevices') and
          not profile.get('ProvisionsAllDevices'), 'Choose an App Store Connect distribution profile.')
    with open('StarkChess.entitlements', 'rb') as f:
        required = plistlib.load(f)
    for capability, value in required.items():
        check(ent.get(capability) == value,
              'Missing capability ' + capability + '. Enable it on the App ID and regenerate the profile.')
    _, _, bundle = ent.get('application-identifier', '').partition('.')
    check(re.fullmatch(r'[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+', bundle),
          'Choose an explicit App ID with an unambiguous bundle identifier.')
    return bundle


def personal_spec(spec):
    """Build a separate development app, leaving the Wi-Fi target untouched."""
    with open('Info.plist', 'rb') as f:
        info = plistlib.load(f)
    info.pop('NSLocalNetworkUsageDescription', None)
    info.pop('NSBonjourServices', None)
    info['UIBackgroundModes'] = ['bluetooth-central', 'bluetooth-peripheral', 'external-accessory']
    info['UISupportedExternalAccessoryProtocols'] = ['com.meta.ar.wearable']
    info['CFBundleDisplayName'] = 'Stark Chess BT'
    # Developer Mode registration. No Apple or Meta credentials go in this package.
    info['MWDAT'].update(MetaAppID='0', ClientToken='', TeamID='')
    output = Path('build/Info-Bluetooth.plist')
    output.parent.mkdir(exist_ok=True)
    output.write_bytes(plistlib.dumps(info))
    for original, replacement in [
        ('INFOPLIST_FILE: Info.plist', 'INFOPLIST_FILE: build/Info-Bluetooth.plist'),
        ('CODE_SIGN_ENTITLEMENTS: StarkChess.entitlements',
         'SWIFT_ACTIVE_COMPILATION_CONDITIONS: "$(inherited) STARK_BLUETOOTH"'),
        ('org.example.starkchess.preview', 'com.crazegaming1115.starkchess.bt'),
        ('MARKETING_VERSION: "1.0"', 'MARKETING_VERSION: "1.1"'),
        ('CURRENT_PROJECT_VERSION: "1"', 'CURRENT_PROJECT_VERSION: "2"'),
    ]:
        check(spec.count(original) == 1, 'Project setting changed: ' + original)
        spec = spec.replace(original, replacement)
    check('CODE_SIGN_ENTITLEMENTS' not in spec, 'Unexpected entitlements in personal project.')
    return spec


def write_spec(signed, bluetooth=False):
    check(not (signed and bluetooth), 'Bluetooth testing and TestFlight are separate builds.')
    spec = Path('project.yml').read_text()
    if bluetooth:
        spec = personal_spec(spec)
    if signed:
        profile_path = os.environ.get('STARK_PROFILE_PATH')
        check(profile_path and Path(profile_path).is_file(), 'Codemagic did not supply the stark_profile file.')
        data = subprocess.check_output(['/usr/bin/security', 'cms', '-D', '-i', profile_path])
        bundle = derive_bundle(plistlib.loads(data))
        number = os.environ.get('BUILD_NUMBER', '')
        check(re.fullmatch(r'[0-9]{1,8}', number), 'Missing numeric Codemagic BUILD_NUMBER.')
        check('org.example.starkchess.preview' in spec and 'CURRENT_PROJECT_VERSION: "1"' in spec,
              'The project template has changed. Check the bundle ID and build number.')
        spec = spec.replace('org.example.starkchess.preview', bundle)
        spec = spec.replace('CURRENT_PROJECT_VERSION: "1"', 'CURRENT_PROJECT_VERSION: "' + str(int(number)+1) + '"')
    Path('.stark-spec.yml').write_text(spec)


if __name__ == '__main__':
    check(sys.argv[1:] in (['check'], ['signed'], ['bluetooth']), 'Choose check, signed or bluetooth.')
    validate_tree()
    write_spec(sys.argv[1] == 'signed', sys.argv[1] == 'bluetooth')
