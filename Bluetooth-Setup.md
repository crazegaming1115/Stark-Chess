# Test Stark Chess with a Windows PC and iPhone

Stark Chess BT is a personal development build for Bluetooth Classic. If the app is already installed, update it in place with the same Apple signing account. Keep the previous IPA as a backup. Use [the practice guide](README.md#first-practice-session) when setup is complete.

## 1. Get your unsigned IPA

**GitHub Actions** — In your repository, open **Actions → Check iPhone build**. Select a successful run that includes the Bluetooth packaging step. Download **StarkChess-Bluetooth** from Artifacts and extract the outer ZIP once. Keep the **.ipa** inside intact. Artifacts are retained for one day. A manual run can generate another copy.

**Codemagic** — You can also use this workflow.

1. Open [Codemagic](https://codemagic.io/apps) and choose **Stark-Chess → Start new build**.
2. Select **main → 3 - Bluetooth personal test**. Leave remote access off. If only two workflows appear, refresh the app configuration from the latest commit on main.
3. Check your remaining build minutes. This uses a Mac mini M2. Start the build once. No signing credentials, TestFlight setup or M4 upgrade are needed for this workflow.
4. When the build succeeds, open **Artifacts** on the Windows PC and download **StarkChess-Bluetooth.ipa**. Leave the file intact. It contains the app for a physical iPhone and needs a signature from your own Apple account before iOS can open it.

## 2. Install over USB

You need a data cable, your own trusted computer and an Apple account. The signing tool is a third-party app that handles Apple credentials. Consider using a dedicated free Apple account that you control. Keep passwords, codes and pairing files private. Leave account security protections on. If sign-in needs a physical security key, iloader currently lists that method as unsupported. Passkey-only sign-in is unverified.

1. Install [iTunes for Windows and the official iloader desktop app](https://github.com/nab138/iloader/blob/main/README.md#how-to-use). The [official download page](https://iloader.app/) offers a Windows MSI. Use the current release.
2. Connect and unlock the iPhone. Tap **Trust** for your own PC if prompted. In iloader, sign in locally and select the iPhone.
3. Choose **Import IPA** and select the file from step 1. Keep the app's URL scheme intact. If asked to revoke existing certificates, pause and check what else depends on them.
4. On iPhone, go to **Settings → General → VPN & Device Management**. If prompted, trust only your own developer account and complete the restart. Go to **Settings → Privacy & Security → Developer Mode**, enable it for development, restart and confirm if prompted. This is separate from the Meta AI developer setting.
5. Open **Stark Chess BT**. Free development profiles expire after seven days. Repeat local signing using the same account to renew. Keep the IPA on the PC. See [Apple’s account limits](https://developer.apple.com/help/account/basics/about-your-developer-account/). [SideStore](https://docs.sidestore.io/docs/installation/prerequisites) is optional if you later want phone-side refresh.

## 3. Check the camera

1. Pair your glasses with Meta AI. Complete [Meta developer verification](https://wearables.developer.meta.com/docs/develop/verification/) and enable Developer Mode in Meta AI. Turn Bluetooth on and wear the glasses.
2. With the iPhone online, open **Stark Chess BT → Camera → Connect glasses**. Approve the Meta AI connection. When you return, tap **Connect glasses** again and approve camera access. Keep Stark Chess open.
3. Leave the phone flat on the table and look around with the glasses. Check that the preview follows your head before calibrating. The Bluetooth version should not ask to join a glasses Wi-Fi network.
4. For [a practice game](README.md#first-practice-session), start with all 32 pieces and keep the full grid in view. Wait for **Tracking**. The app tries to find the grid and near side automatically. If it needs help, use **Find board** or **Set corners**.

If you encounter a failure, record the step and the first error, with account details hidden. A successful cloud compile alone cannot establish that the app will sign, register with Meta or receive frames.

## Developer notes

The [Meta team describes the Bluetooth test configuration](https://github.com/meta/meta-wearables-dat-ios/issues/276) and [the transport differences](https://github.com/meta/meta-wearables-dat-ios/issues/354). The app requests medium resolution at 15 frames per second. The live badge measures delivered preview frames. It omits both paid Wi-Fi capabilities. See [Apple's free account limits](https://developer.apple.com/help/account/basics/about-your-developer-account/).

The reproducible Mac build uses `bash Scripts/cloud-build.sh bluetooth`. On a Mac with Xcode, you can alternatively open the resulting StarkChess.xcodeproj, select a Personal Team and a unique bundle identifier, and run the app on a paired iPhone directly. Do not submit the Bluetooth development package for distribution.
