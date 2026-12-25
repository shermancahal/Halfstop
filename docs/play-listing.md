# Google Play: the store listing and the App content forms

What to type into Play Console, worked out from what the app actually does,
so the answers agree with `privacy.html`, the code and each other. Play checks
the Data safety form against the privacy policy and against the app at
review, and a mismatch is a rejection - or, later, a policy notice.

Nothing here needs to be right the first time for **internal testing**: Play
lets an internal release out before the listing and most of these forms are
finished. All of it is needed before a closed or production release.

The in-app purchase setup is separate, in the Google Play section of
[payments.md](payments.md). Uploading the build and the listing from the Mac
with a service account, up to Send for review, is in
[store-api-access.md](store-api-access.md).

---

## Store listing (Grow users → Store presence → Main store listing)

**App name** (30 characters at most):

```
Halfstop: Photographer's Atlas
```

**Short description** (80 at most - this one is 79):

```
Pin places you want to photograph and see when the sun and moon rise over them.
```

**Full description** (4000 at most). Every feature is listed as free or
Premium the way `assets/js/lib/tiers.js` gates it, because a store listing
that promises a Premium feature as free is the misleading-claims kind of
rejection:

```
Halfstop is a map for photographers. It shows when the light will be right at the places you want to shoot, and how to get to them.

Find a spot on topo or satellite maps, check that it's public land, and see which forest roads go there and what they're open to. Drop a pin, and it gives you sunrise, sunset, golden hour, blue hour and the moon for that exact spot. Lines on the map run from the pin toward the sun, the moon and the Milky Way at any hour today or tonight, so you can see whether a ridge will block them before you drive out.

THE LIGHT
• Sunrise, sunset, golden hour, blue hour, moonrise and moonset for any pin
• Lines from a pin to the sun, the moon and the Milky Way at any time today or tonight
• The chance of aurora at a pin and the current Kp index, from NOAA
• Eclipse paths, the Milky Way outlook, sky brightness on the Bortle scale, and light pollution seen from space
• Weather maps: radar, temperature, cloud cover, wind, rain, snow, fog and storm tracks, with the forecast for the middle of the map (Premium)

GETTING THERE
• Forest Service roads and what each one is legally open to, from the Motor Vehicle Use Maps
• USGS roads, 4WD roads and trails, and every Forest Service trail by name
• National forest, BLM, state land, wilderness and park boundaries, so you know where you can stop and set up
• Directions to any pin in Apple Maps, Google Maps or Waze
• Trip planning with the road route drawn between your stops (Premium)
• Offline maps for places with no signal (Premium)

THE MAP AND YOUR PINS
• USGS topographic maps, aerial imagery, hillshade, contours and drone ceilings
• 71 pin symbols, from overlooks and waterfalls to tent sites and fuel, white on colors that stand out on any map
• Folders, and folders inside folders, for each trip or season, or for the light a place needs
• Move a saved pin by dragging it. Pins that crowd together merge into one marker with a count
• Search for a place by name, from OpenStreetMap
• Open GPX, KML, KMZ and GeoJSON files, including saved places exported from Google Maps and waypoints from GaiaGPS
• Export any folder as GPX or GeoJSON, or send it as a link that opens on any phone or computer
• Sync up to 100 folders and 100 waypoints between your devices, free

PREMIUM
Premium pays for the features that cost us money each time someone uses them:
• Weather maps
• Offline map downloads
• Syncing any number of folders between devices
• Inviting others to view a folder or work on it with you
• Search that also finds businesses and street addresses, from Mapbox
• Trip planning with road routing
• Photographs on a waypoint, synced between your devices
• State-level detail maps and extra basemaps

$4.99 a month or $49 a year in the US, through Google Play. There is a free month to try it first, with nothing to cancel: it simply ends. Cancel a subscription any time in the Play Store.

No ads, no analytics, no tracking.

Maps are for planning. Carry a paper map where it matters, and use your own judgment in front of the actual ground.
```

**Release notes** (Release → Production → Create new release; 500 at most -
this one is 495). The same text as the App Store's What's New, word for word:

```
• On a phone, Layers, Folders, Waypoints and Details are tabs along the bottom, and a pin's card stays at the foot of the map until closed
• Move a saved pin: tap it, press Move and drag it
• 71 pin symbols in nine groups, white on eight bright colors
• Crowded pins merge into one marker with a count
• New layer: Forest Service trails, each named on the map
• Forecast layers show the value at the map's center
• Fixed: GaiaGPS photos, snowfall, USGS trails, and the map slowing down over time
```

**Graphics**

| Asset | File |
| --- | --- |
| App icon, 512 × 512 | `assets/img/icon-512.png` |
| Feature graphic, 1024 × 500 | `docs/store/play-feature-graphic.png` - `node tools/build-feature-graphic.mjs` on the Mac, below |
| Phone, 7-inch and 10-inch tablet screenshots, 2 to 8 each | `docs/store/screenshots/` - `node tools/build-store-screenshots.mjs`, below |

Feature graphic: the medallion, name and tagline on navy at the left, over
the same map as the App Store header (Long Point, New River Gorge, on the
Byways Topo from Mapbox, with the pin's sun and moon lines) fading in on the
right. The map is drawn from the live site at twice Play's size, so its lines
and labels read as they do in the App Store artwork. Run it on the Mac, where
the map tiles load and the site's serif is installed:

```
CHROMIUM_PATH="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" node tools/build-feature-graphic.mjs
```

`--spot=dolly-sods` or `--basemap=usgs-topo` pick another map, as for the App
Store header; `--photo` puts the website's topographic photograph behind it
instead, as the first graphic had. It also writes the map alone as
`docs/store/play-feature-map-<spot>-<basemap>.png`, which is not uploaded.
None of these files is kept in git.

Screenshots: Play wants 16:9 or 9:16 exactly, and a device's own screenshots
are rarely either, so they are taken by a script instead:

```
node tools/build-store-screenshots.mjs
```

It photographs the live site in a browser the size of each device and writes
seven per device, each set into its own folder under `docs/store/screenshots/`
(`--only=play` takes just these three; the App Store's two sizes are in
[app-store-listing.md](app-store-listing.md)):

| Folder | Size | Play's box |
| --- | --- | --- |
| `phone/` | 1080 x 1920 (9:16) | Phone screenshots |
| `tablet-7/` | 2048 x 1152 (16:9) | 7-inch tablet screenshots |
| `tablet-10/` | 2560 x 1440 (16:9) | 10-inch tablet screenshots |

The scenes follow the description: a pin's sun and moon times with Draw
pressed, so its lines toward the sun and moon are on the map (Oxbow Bend);
forest roads and named Forest Service trails at Dolly Sods, on USGS topo;
public land around Moab; sky brightness with its scale along the bottom; a
trip's folders of pins in the Tetons (sample folders the script puts in the
browser before the page loads, so nothing of yours is in the picture);
satellite over Horseshoe Bend; and the layers. Each has a one-line caption
over the screen, on the feature graphic's navy, and a plain copy in `raw/`.
The tablets are landscape and show the panel beside the map, as a tablet
does. Run it on the Mac, where the map tiles load, and look at each before
uploading - a scene whose tiles failed comes out as an empty map, or with a
"not returning any tiles" notice on it. A scene that fails is reported and
the rest are still taken; `--only=tablet-10` (or any of the three,
comma-separated) retakes one set. Playwright's own Chromium isn't installed
on the Mac, so point it at Brave:

CHROMIUM_PATH="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" node tools/build-store-screenshots.mjs
```

If screenshots time out (`page.screenshot: Timeout`), put `HEADED=1` in front
of the command: the windows show while it works, and draw with the Mac's own
graphics rather than the hidden browser's.

Upload them in number order; the first three are what shows before anybody
scrolls. Each scene is a link in the script's `SCENES`, so one can be moved
somewhere else without touching the rest.

**Other parts of the listing you can change** (Play Console, Grow users ›
Store presence). Play has no header or footer art beyond the feature
graphic, but it has these:

- **Promo video**: a YouTube link. It plays at the top of the listing, with
  the feature graphic as its cover.
- **Custom store listings**: up to 50 other versions of the listing (name,
  icon, descriptions, graphics), each shown to people in chosen countries,
  to people who searched for chosen words, to people who stopped using the
  app, or at its own link. One could open on the night sky for searches
  like "milky way".
- **Store listing experiments**: A/B tests of the icon, feature graphic,
  screenshots and descriptions against the main listing.
- **Promotional content**: cards in the Play Store for a major update, an
  event or an offer, with their own image and dates. A 1.1 card is one use.

**Category**: *Maps & Navigation*. **Tags**: photography, maps, outdoors.

**Contact details** (Store settings): email `support@halfstop.app`, website
`https://app.halfstop.app/`.

---

## App content (Policy and programs → App content)

### Privacy policy

```
https://app.halfstop.app/privacy.html
```

### App access

Choose *All or some functionality is restricted*. Most of the app works with
no account, but Premium is behind sign-in and a subscription, and Play's
reviewers need to reach it without paying. Make them an account:

1. Sign up on the website with an address you control, such as a
   `+review` alias of your own.
2. In **Admin** (the footer link, on your account), grant that account Premium
   with no end date.
3. In the form: name *Premium review account*, the email and password (not
   Google - reviewers cannot use a Google account of yours), and:
   > Open the settings menu, tap Sign in, and sign in with this email and
   > password. Premium is granted on this account: weather layers, offline
   > downloads, trip routing, waypoint photos, state maps, extra basemaps,
   > Mapbox search, unlimited sync and inviting others to a folder. Everything
   > else works without signing in.

Play states that reviewers will not create accounts, buy, or start a trial,
so the account has to arrive with Premium already on it. Keep its password
unchanged while a review is open, and keep the grant in place for as long as
the app is listed: Play reviews every update, not just the first.

### Ads

*No, my app does not contain ads.*

### Content rating

Start the questionnaire, category *All other app types*. The answers that
matter:

| Question | Answer | Why |
| --- | --- | --- |
| Violence, sexuality, language, drugs, gambling | No | None of it |
| Users interact or exchange content | **Yes** | Folder invitations let two accounts share and edit places |
| Shares the user's current location with other users | No | Pins are shared; the live position never leaves the device |
| Digital purchases | **Yes** | Premium |

It should come out as *Everyone*, with the interaction and purchase notes.

### Target audience

*18 and over*. The privacy policy already says Halfstop is not directed at
children, and choosing any age under 18 brings extra requirements - under 13
puts the app into the Families policy - for an audience it is not built for.

### Data safety

The rule Play applies: data is *collected* when it leaves the device for us or
a service working for us. What stays on the phone - photographs, downloaded
maps, the live position, files opened - is not collected, and is not declared.
Service providers acting on our behalf (Supabase, Stripe, Resend) are not
*sharing*.

**Overview answers**

| Question | Answer |
| --- | --- |
| Does the app collect or share any of the required user data types? | Yes |
| Is all collected data encrypted in transit? | Yes (HTTPS everywhere) |
| Do you provide a way for users to request that their data is deleted? | Yes |

**Data types** - each one: *Collected: yes, Shared: no, Processed
ephemerally: no, Required or optional: optional* (all of it only exists with an
account, and an account is optional):

| Category → type | Purpose | Where it comes from |
| --- | --- | --- |
| Personal info → **Email address** | Account management, App functionality | Sign-up, sign-in links |
| Personal info → **Name** | Account management | A display name, or Google's name on Google sign-in |
| Personal info → **User IDs** | Account management, App functionality | The account id; also given to Google Play to tie a purchase to the account |
| Location → **Precise location** | App functionality | The coordinates of saved pins, synced to the account. They are places the user chose rather than where the device is, but the privacy policy already treats them as personal location data, and declaring more than the minimum is the safe side of this form |
| Financial info → **Purchase history** | App functionality | Whether the account has Premium, from where, until when |
| App activity → **Other user-generated content** | App functionality | Folder names, pin names and notes, and who a folder is shared with |
| Photos and videos → **Photos** | App functionality | With Premium, the photographs on a user's pins, uploaded so their other devices and the people a folder is shared with can see them (October 22, 2026 on) |
| App activity → **In-app search history** | App functionality | What is typed into the search box goes to komoot's Photon, and on Premium to Mapbox as well, to find the place. We keep none of it, but they are not ours to promise that for, so it is not marked ephemeral. The privacy policy names both, and the form should not say less than the policy |

**Not collected** - leave these unchecked: videos, files and docs (read on the device), app
activity and interactions (other than search, above), web browsing, app info and performance (no crash or
analytics SDK), device or other IDs, contacts, calendar, messages, audio,
health, fitness.

### Account deletion

| Field | Value |
| --- | --- |
| Delete account URL | `https://app.halfstop.app/faq.html#close-account` |
| Can users delete some data without deleting the account? | Yes - folders and pins are deleted in the app |

The FAQ answer holds the actual *Delete* button, on the web as well as in the
app, which is what Play asks for: a way to delete the account without
reinstalling the app.

### The rest

*Government app*: no. *Financial features*: none. *Health*: no. *News*: no.

---

## Before production, if the Play account is a personal one

Google requires personal developer accounts created since November 2023 to
run a **closed test with at least 12 testers, opted in, for 14 days in a row**
before production access can even be applied for. An account registered as an
organization - Halfstop, LLC, with a D-U-N-S number - is exempt. Play Console's
Dashboard says which applies; if it is the closed test, start it as early as
possible, because the 14 days only begin once twelve people are in.
