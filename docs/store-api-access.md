# Store uploads from the Mac: API access for App Store Connect and Google Play

With one key for each store on the Mac, a script there can do the uploads
that otherwise take an afternoon in two web consoles: the new build, the
screenshots, the feature graphic and every text field. It stops short of
submitting. You look over each store's page in its console, as it will be
reviewed, and press the last button yourself.

Neither key goes into this repository, into Supabase or into a chat. Both
live in `~/Documents/Claude/Keys/` on the Mac, next to the Play upload key,
and the scripts read them from there without printing them.

---

## App Store Connect: an API key with the App Manager role

The In-App Purchase key already set up in [payments.md](payments.md) can't be
used for this. Apple keeps the two kinds apart: that one only checks
purchases.

1. App Store Connect → **Users and Access** → **Integrations** →
   **App Store Connect API** → **Team Keys**. The first time, Apple asks the
   Account Holder to request access to the API before any key can be made.
2. **Generate API Key** (or **+**). Name it `halfstop-uploads` and give it the
   **App Manager** role. That role can create a version, change its text and
   screenshots, attach a build and upload builds. It can't add or remove
   users, and it has no access to agreements, tax or banking.
3. **Download** the key. Apple offers the `.p8` file once only. Move it to
   `~/Documents/Claude/Keys/`, keeping its name, `AuthKey_` and then the Key
   ID.
4. The **Issuer ID** is shown above the list of keys. It isn't a secret, but
   it belongs with the key, so save it next to the key from Terminal, with
   your Issuer ID in place of the capitals:

   ```
   echo YOUR-ISSUER-ID > ~/Documents/Claude/Keys/app-store-connect-issuer.txt
   chmod 600 ~/Documents/Claude/Keys/AuthKey_*.p8
   ```

What the script does with it, for each new version:

- creates the version (1.1.<build>) if it isn't there yet
- sets the promotional text, description, What's New and keywords from
  [app-store-listing.md](app-store-listing.md)
- replaces the iPhone 6.9" and iPad 13" screenshots with the ones in
  `docs/store/screenshots/`, in order
- attaches the build, once App Store Connect has finished processing it
- uploads the build itself from the command line with the same key, so
  Xcode's own sign-in is no longer needed for that step

It never creates a review submission. When it's done, you open the version
page, check it over, and press **Add for Review** → **Submit for Review**
yourself.

The iOS 27 product page header and search artwork are new. If the API
doesn't take them yet, those two stay a drag and drop in the version page.

Revoke the key at any time from the same Team Keys page. Anything signed
with it stops working at once.

---

## Google Play: a publishing service account

The `play-billing` service account in [payments.md](payments.md) is the
server's. Its key is in Supabase, and it can only read orders. This one is
separate and lives on the Mac alone, so a leak of the server's key could
never push an app update, and the reverse.

1. [Google Cloud console](https://console.cloud.google.com) → the project that
   already has the **Google Play Android Developer API** enabled (the
   `play-billing` one).
2. IAM & Admin → **Service accounts** → Create service account. Name it
   `play-publisher`. Skip the step that offers roles in the Cloud project;
   it needs none.
3. Open it → **Keys** → Add key → Create new key → **JSON**. Move the
   download to `~/Documents/Claude/Keys/halfstop-play-publisher.json`, then:

   ```
   chmod 600 ~/Documents/Claude/Keys/halfstop-play-publisher.json
   ```

4. Play Console → **Users and permissions** → Invite new users → the service
   account's email (it ends in `iam.gserviceaccount.com`). Under **App
   permissions**, add Halfstop and tick:
   - *Release to production, exclude devices, and use Play App Signing*
   - *Release apps to testing tracks*
   - *Manage store presence*

   Leave the account permissions and the financial ones unticked. Invite.
   Google can take hours, now and then a day, before the new account can use
   the API.

What the script does with it, for each new version:

- uploads the signed `.aab`
- makes a production release with the release notes, as a **draft**
- sets the short and full description from [play-listing.md](play-listing.md)
- replaces the feature graphic and the phone, 7-inch and 10-inch tablet
  screenshots
- saves all of it with Play's option to hold changes back from review

The draft release waits under Production, and the listing changes wait in
**Publishing overview**, until you press **Send for review** and **Start
rollout**. The first run will show whether Play holds the listing changes the
way its documentation says. If it doesn't, turn on **Managed publishing** in
Publishing overview, so nothing goes live before you press **Publish**.

To take the access away, remove the account in Users and permissions, or
delete its key in the Cloud console.

---

## Once both are in place

Say so in a session with the Mac attached. The first run uploads nothing.
It signs in to each store, lists what it would change, and stops, so you can
check it against the consoles before anything is sent.
