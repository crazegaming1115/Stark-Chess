# Install Stark Chess on iPhone with TestFlight

**Using a free Apple account?** Follow the [personal Bluetooth test guide](Bluetooth-Setup.md) instead. The steps below are for Wi-Fi streaming via TestFlight.

This is a prototype for solo practice or training with a consenting partner. A cloud Mac compiles the iPhone app. Your iPhone runs the chess engine. You can use Safari to manage the accounts below. If a control is missing, open Safari’s page menu and choose **Request Desktop Website**.

## 1. Check before paying

- **Glasses.** Pair your Gen 3 glasses in Meta AI. Update the glasses and the app. Complete [Meta developer verification](https://wearables.developer.meta.com/docs/develop/verification/) for the account you use with the glasses. In **Meta AI → Settings → App Info**, tap the app version five times and enable Developer Mode. Keep Meta AI open until it finishes updating the glasses. This switch lives inside Meta AI.
- **Build.** Open your GitHub repository in Safari. Under **Actions → Check iPhone build**, look for a green check on the latest commit. Choose **Run workflow** if needed. This checks that Xcode can compile the project. It cannot confirm live camera behavior or produce a signed installation.
- **If Actions is unavailable**, go to [Codemagic](https://codemagic.io/apps), authorize only this repository and add it as an iOS app using its existing YAML configuration. Run **1 - Check iPhone build**. Review your [build-minute allowance](https://docs.codemagic.io/billing/pricing/) first. There’s no need for an Apple signing key for this check.

If you only have a download, create a **private** repository at [github.com/new](https://github.com/new). In Safari use **Add file → Upload files**. Upload `StarkChess.zip` unopened and `codemagic.yaml` alongside it at the top level. Commit and use the Codemagic check. If needed, tap a copy of the ZIP in Files to find the YAML inside. Skip this upload if your repository already contains the project.

## 2. Register your private build with Apple

This TestFlight route requires an active [Apple Developer Program membership](https://developer.apple.com/programs/enroll/) at US$99 per year in the US. A free Apple Account cannot sign this TestFlight build. [You can enroll on iPhone](https://developer.apple.com/help/account/membership/enrolling-in-the-app/). Confirm the build and Meta access first.

1. In Safari open [Apple Developer](https://developer.apple.com/account/), sign in with the account used to enroll, and choose **Certificates, Identifiers & Profiles → Identifiers**. If this does not appear, check your team and active membership. Only the Account Holder or an Admin can [register an App ID](https://developer.apple.com/help/account/identifiers/register-an-app-id/). Tap **+** and select **App IDs → App**. Choose **Explicit**. Pick a unique bundle ID such as `com.yourname.starkchess123`. Enable both **Hotspot Configuration** and **Access Wi-Fi Information** before registering. These allow the iPhone to join the glasses’ Wi-Fi for video.
2. In [App Store Connect](https://appstoreconnect.apple.com/apps), choose **+ → New App → iOS**. Choose that bundle ID, an available name, your language and a unique SKU such as `starkchess01`. Creating this record leaves the app private.

## 3. Connect Apple signing to Codemagic

Use a private account you control. An [Apple team key](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/) can access other apps on the team too. Keep credentials, passwords and verification information out of GitHub, chat and screenshots. Upload signing files only through the relevant provider’s own authenticated settings. Restrict who may edit this repository and run signed builds.

1. In **App Store Connect → Users and Access → Integrations → App Store Connect API**, request API access if prompted. Under **Team Keys**, generate a dedicated key with **App Manager** access. Record the Key ID and Issuer ID. Save the private `.p8` file securely in Files. Apple only offers one download.
2. In [Codemagic](https://codemagic.io/apps), add the repository if needed. Go to **Team settings → Team integrations → Developer Portal → Manage keys → Add key**. Enter the IDs, choose your `.p8` file and name this integration exactly **stark_key**.
3. In **Team settings → codemagic.yaml settings → Code signing identities → iOS certificates**, use **Generate certificate → Apple Distribution** with that integration. If prompted, save the certificate and password securely and upload it back into the same area. Confirm the saved certificate’s reference is **stark_cert**. If your team already has a usable certificate, you can import it instead. Leave unrelated certificates intact.
4. In [Apple Profiles](https://developer.apple.com/account/resources/profiles/list), create an **App Store Connect** distribution profile for this App ID. Select the same distribution certificate, name the profile and generate it.
5. Back in **Codemagic → Code signing identities → iOS provisioning profiles**, tap **Fetch profiles**, choose that profile, enter **stark_profile** as its reference and download the selection. Look for the green check that indicates the certificate matches. The build reads the bundle ID from this profile, so there is no code to edit.

See [Codemagic’s signing guide](https://docs.codemagic.io/yaml-code-signing/signing-ios/) for the current controls.

## 4. Send the build to your own TestFlight

1. In Codemagic, choose the app and the branch you checked. Start **2 - Private TestFlight**. This signs and uploads an internal-only build to your App Store Connect account. The workflow does not submit the app for public review.
2. Once Apple finishes processing, go to **App Store Connect → Apps → your app → TestFlight**. Complete any required build information and answer Apple’s compliance questions for your build.
3. Under **Internal Testing**, create a group. Select **Add Builds** to assign your build and **Invite Testers** to add your own account. Install [TestFlight](https://apps.apple.com/us/app/testflight/id899247664) and open the invitation on the same iPhone.
4. TestFlight builds [expire after 90 days](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers). Run the signed workflow again for a fresh build. If you discontinue testing, remove the Codemagic integration and revoke the dedicated API key in Apple’s portal.

## 5. Try the glasses

Wear the glasses, keep Bluetooth and Wi-Fi enabled, then open Stark Chess and select the glasses camera. Approve the Meta AI handoff and requested permissions. Allow Local Network access and accept joining your glasses’ Wi-Fi. Return to the coach and start again if prompted. Keep the app open while using the camera. For spoken moves, select your glasses as the audio destination in Control Center. Tap Voice in the app, check the output and confirm it. The app mutes speech if the output changes.

Begin with a well-lit board and keep all four corners in view. Check the board and turn before trusting a suggestion. A moving viewpoint, reflections or tall pieces can cause missed or incorrect moves.

## If setup stops

- **No developer toggle or a failed registration.** Check the account tied to your glasses, Meta’s verification status and the on-glasses software update in Meta AI. This project uses a custom callback for your own verified Developer Mode session. It does not configure a Meta public release channel.
- **Missing capability or mismatched profile.** Check both Wi-Fi capabilities on the Apple ID for the app. Regenerate the profile, fetch it again in Codemagic and make sure it matches your distribution certificate.
- **Compiler or package error.** Share only the first error and its surrounding non-sensitive lines. The GitHub check selects Xcode 27.2. Codemagic uses Xcode 27. Both use [Meta Wearables DAT 1.2.0](https://github.com/meta/meta-wearables-dat-ios/tree/1.2.0), iOS 17.2 or later and an iPhone. The SDK itself may require a newer Meta AI app or firmware.
- **No camera feed.** Check Local Network and Bluetooth permissions for Stark Chess in iPhone Settings, then reconnect the glasses. The Wi-Fi link can temporarily replace your normal Wi-Fi. The build disables optional Meta SDK analytics and crash reporting.
