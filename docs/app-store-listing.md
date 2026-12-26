# App Store: the listing, App Privacy, age rating and App Review

What to type into App Store Connect for the iPhone app, worked out from what
the app actually does, so it agrees with `privacy.html`, with the Google Play
answers in [play-listing.md](play-listing.md) and with itself. Apple checks the
App Privacy answers against the app and the privacy policy at review, and a
mismatch is a rejection.

The fields are in the order App Store Connect asks for them. Character limits
are Apple's; each text below is under its limit.

The in-app purchase setup is separate, in the App Store section of
[payments.md](payments.md); the build and TestFlight steps are in
[mobile-app.md](mobile-app.md) §6b. Uploading all of this from the Mac with an
API key, up to the Submit button, is in [store-api-access.md](store-api-access.md).

---

## Before submitting for review

Two things App Review checks in the app itself. Both are built; each has
console steps that have to be done before it works.

- **Sign in with Apple** (guideline 4.8), required because the app offers
  Continue with Google. The App ID has Sign in with Apple checked, and Supabase's
  Apple provider is on with `com.halfstop.app` in Client IDs. Section 2 of
  [app-auth.md](app-auth.md).
- **Buying Premium in the app** (guidelines 3.1.1, 3.1.2 and 3.1.3(b)). The
  Paid Apps agreement, the two subscriptions, the In-App Purchase key in
  Supabase and the server notifications: the App Store section of
  [payments.md](payments.md). Check both subscriptions on the version page
  before submitting.

Try both on a TestFlight build first: sign in with Apple, then buy a month
as a Sandbox tester. The free month is not offered in the iPhone app - Apple
refuses an app that unlocks paid features any way but a purchase - so the
description below does not mention it.

---

## App Information (General → App Information)

| Field | Value |
| --- | --- |
| Name (30) | `Halfstop: Photographer's Atlas` |
| Subtitle (30) | `Find the spot. Time the light.` |
| Primary category | Navigation |
| Secondary category | Photo & Video |
| Content rights | *Yes, it contains third-party content, and I have the necessary rights.* The basemaps and layers come from USGS, NOAA, NASA, the BLM and the Forest Service (US government, public domain), OpenStreetMap (ODbL, credited on the map), Esri and Mapbox (under their terms, credited on the map). |
| Age rating | 4+, from the questionnaire below |

### Age rating (App Information → Age Rating → Edit)

Answered from Apple's own definitions, which are quoted where the answer is
not obvious. The result is **4+**.

| Section | Question | Answer | Why |
| --- | --- | --- | --- |
| In-App Controls | Parental Controls | No | |
| | Age Assurance | No | |
| Capabilities | Unrestricted Web Access | **No** | Apple: "Users can navigate to any webpage within the app or freely browse the web". A link in a note opens in Safari, and Continue with Google opens Google's sign-in page and comes straight back. Neither is a browser in the app. |
| | User-Generated Content | **No** | Apple: "the broad distribution of content created by users". A folder goes to the people its owner invites, or to whoever they send a link to. Nothing is listed, searchable or shown to strangers. |
| | Social Media | No | No feed, likes, follows or discovery. |
| | Messaging and Chat | No | |
| | Advertising | No | |
| Mature Themes | Profanity, horror, alcohol, tobacco or drugs | None | |
| Medical or Wellness | Medical or treatment information; health or wellness topics | None | |
| Sexuality or Nudity | All three | None | |
| Violence | All four, including guns or other weapons | None | Wildlife management areas are land boundaries, not hunting content. |
| Chance-Based Activities | Gambling, simulated gambling, contests, loot boxes | None | |

**Made for Kids:** No. The privacy policy already says Halfstop is not
directed at children, as the Play listing's audience of 18 and over does.

---

## App Privacy (Privacy policy URL, then the data questions)

**Privacy policy URL**

```
https://app.halfstop.app/privacy.html
```

Apple's rule, like Play's: data is *collected* when it leaves the device and
we, or a service working for us, can read it for longer than it takes to
answer the request. What stays on the iPhone is not collected and is not
declared. This covers downloaded maps, the live position and the files
opened - and photographs on an account without Premium.

**Do you or your third-party partners collect data from this app?** Yes.

**Tracking:** none of it is used to track anybody. Answer *No* to tracking
for every type. There is no advertising, no analytics and no data broker.

Each type below: **linked to the user** unless it says otherwise, **not used
for tracking**, purpose **App Functionality** only. All of it exists only with
an account, and an account is optional.

| Category → type | Linked | What it is |
| --- | --- | --- |
| Contact Info → **Email Address** | Yes | Sign-up, sign-in links, folder invitations |
| Contact Info → **Name** | Yes | A display name, or the name Google or Apple gives at sign-in |
| Identifiers → **User ID** | Yes | The account id; also given to the App Store to tie a purchase to the account |
| Location → **Precise Location** | Yes | The coordinates of saved pins, synced to the account. They are places the user chose rather than where the phone is, but the privacy policy treats them as personal location data, and declaring more than the minimum is the safe side of this form, as on Play |
| Purchases → **Purchase History** | Yes | Whether the account has Premium, from where, and until when |
| User Content → **Photos or Videos** | Yes | With Premium, the photographs on the account's pins, uploaded so its other devices and the people a folder is shared with can see them |
| User Content → **Other User Content** | Yes | Folder names, pin names and notes, and who a folder is shared with |
| Search History → **Search History** | **No** | What is typed into the search box goes to komoot's Photon, and on Premium to Mapbox, to find the place. It is sent with no account id, and we keep none of it. But they are not ours to make promises for, so it is declared, not linked |

**Not collected.** Leave these unchecked:

- Coarse Location: the phone's own position never leaves it.
- Customer Support: support is by email, outside the app.
- Browsing History, Usage Data, Diagnostics: there is no crash or analytics SDK.
- Contacts, Health and Fitness, Financial Info other than purchases, Sensitive Info, Device ID, Audio, Emails or Text Messages, Surroundings, Body, Other Data.

---

## The version page (iOS App → the version)

### Screenshots

App Store Connect requires two sets for this app, because it runs on iPad as
well as iPhone: the iPhone slot called *iPhone with Dynamic Island (medium
display)*, which is the 6.3" iPhones (15, 16, 17 and their Pro models), and
the 13" iPad. It scales them down for every smaller device. Until the 6.3"
slot is filled it is the only iPhone slot offered, and it refuses the 6.9"
size with "File dimensions are invalid". The 6.9" set is optional, for the
large iPhones; without it they show the 6.3" set.

| Display | Size | Folder |
| --- | --- | --- |
| iPhone 6.3" (required) | 1206 × 2622 | `docs/store/screenshots/iphone-6.3/` |
| iPhone 6.9" (optional) | 1320 × 2868 | `docs/store/screenshots/iphone-6.9/` |
| iPad 13" | 2048 × 2732 | `docs/store/screenshots/ipad-13/` |

On the Mac, in the clone:

```
cd ~/Halfstop
git pull
CHROMIUM_PATH="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" node tools/build-store-screenshots.mjs --only=apple
```

It photographs the live site at each size, the same seven scenes as Play, in
the order the description runs: a pin's times with its lines toward the sun
and moon, forest roads and named trails at Dolly Sods, public land at Moab,
dark skies, a trip's folders, satellite and the layers. Each comes out twice:
in the device's folder with a one-line caption over the screen, and plain in
`raw/` inside it. Upload one kind or the other, not a mix. Everything else
about it is in [play-listing.md](play-listing.md). Look at each picture
before uploading, and drag them into App Store Connect in number order; the
first three are what shows in search results.

### Product page header and search artwork (iOS 27)

Optional. On iOS 27 and iPadOS 27 the product page can open with a wide
picture above the name, and search results can show one too. Apple reviews
them separately from the app, so they can be added or changed while a
version is live (App Store Connect: the version page under Product Page
Information, or Asset Library). Older iOS versions don't show them.

| Placement | Size | File |
| --- | --- | --- |
| Product page header | 3840 × 1646 (21:9), PNG only | `docs/store/app-store-header-new-river-gorge-usgs-topo.png` or `-byways-mapbox.png` |
| Search results | 3840 × 2560 (3:2) | `docs/store/app-store-search-new-river-gorge-usgs-topo.png` or `-byways-mapbox.png` |

```
CHROMIUM_PATH="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" node tools/build-store-header.mjs --basemap=usgs-topo,byways-mapbox
```

It draws the map at Long Point in New River Gorge, with the pin's lines
toward the sun and moon and the app's buttons hidden: the river in its gorge,
the US 19 bridge, and the relief shading on both sides. `--spot=dolly-sods`
(Bear Rocks on the Allegheny Front) and `--spot=oxbow-bend` are the
alternatives. `usgs-topo` is the USGS map with its place names;
`byways-mapbox` is the house map drawn from Mapbox's geometry, with hill
shading, an editors' basemap in the app that a link still opens. Leaving
out `--basemap` draws all three, the plain house topo too. The
map is drawn at a quarter of the size and enlarged four times, so its lines
and labels stay readable when the App Store shows the picture 400 points
wide on a phone. Only the middle of each picture (Apple's "art safe area")
is shown on every device; the `-guides` copies outline it. Upload the plain
ones, not the `-guides` ones. Apple also takes a 5–30 second video for the
header, which this doesn't make.

### Promotional text (170)

Changeable at any time without a new build.

```
New in 1.1: tabs along the bottom on phones, saved pins you can move by dragging, and 71 pin symbols, white on eight bright colors.
```

### Description (4000)

Every feature is listed as free or Premium the way
`assets/js/lib/tiers.js` gates it. Nothing names another platform's store,
which Apple refuses in metadata (guideline 2.3.10). The subscription
paragraph and the two links at the end are what guideline 3.1.2 asks an app
with an auto-renewing subscription to say.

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

Premium is $4.99 a month or $49 a year in the US, as an auto-renewing subscription. Payment is charged to your Apple Account when you confirm the purchase. The subscription renews automatically unless it is canceled at least 24 hours before the end of the current period, and renewal is charged within the 24 hours before the period ends. Manage or cancel it in your Apple Account settings.

No ads, no analytics, no tracking.

Maps are for planning. Carry a paper map where it matters, and use your own judgment in front of the actual ground.

Terms of use: https://app.halfstop.app/terms.html
Privacy policy: https://app.halfstop.app/privacy.html
```

### What's New in This Version (4000)

The same text as Google Play's release notes, word for word, so the two
stores say the same thing about each version. Play's limit is 500 characters,
so this is written to fit that; this one is 495. Everything else that changed
is in the FAQ's What's new.

```
• On a phone, Layers, Folders, Waypoints and Details are tabs along the bottom, and a pin's card stays at the foot of the map until closed
• Move a saved pin: tap it, press Move and drag it
• 71 pin symbols in nine groups, white on eight bright colors
• Crowded pins merge into one marker with a count
• New layer: Forest Service trails, each named on the map
• Forecast layers show the value at the map's center
• Fixed: GaiaGPS photos, snowfall, USGS trails, and the map slowing down over time
```

### Keywords (100)

Comma-separated with no spaces after the commas, since spaces count. Words
already in the name and subtitle are left out (*photographer, atlas, spot,
light*), because Apple indexes those anyway. This one is 99 characters:

```
photography,golden hour,sunrise,sunset,moon,milky way,aurora,topo,gpx,scout,blm,public land,offline
```

### URLs

| Field | Value |
| --- | --- |
| Support URL | `https://app.halfstop.app/faq.html`, where the contact address is |
| Marketing URL | `https://app.halfstop.app/` |

### Version and copyright

| Field | Value |
| --- | --- |
| Version | The one the build printed: `1.1.` followed by the build number. It has to match the build exactly. |
| Copyright | `2026 Halfstop, LLC` |

### App Review Information

**Sign-in required:** Yes. Use the same review account as Google Play: an
email and password, with Premium granted with no end date in Admin. Type the
email and password into the two fields here. They are not in this repository,
and should not be.

**Contact information:** your name, a phone number App Review can call, and an
email address.

**Notes** (4000):

```
Halfstop is a map for planning photography trips. Most of it works without an account: tap the map to see what is there, press the pin button to drop a pin with its sunrise, sunset and moon times, and open Layers to switch maps and overlays. The (i) beside a layer explains it.

To sign in with the review account: tap the gear at the top of the screen, then Sign in, and use the email and password above. Sign in with Apple is on the same screen. Premium is granted on that account, so its features can be seen without a purchase: weather layers, offline map downloads (the download button at the top of the screen), trip routing, photographs on a waypoint, state detail maps, extra basemaps, place and address search, unlimited sync and folder invitations.

Premium is sold in the app as an auto-renewing subscription, monthly or yearly, through the App Store. To see the purchase, sign out, create a new account with any email address (or Sign in with Apple), then tap the gear and Account: the plan, its two prices, the renewal terms, Restore purchases, and the terms of use and privacy policy are on that page.

Location is used only to center the map on the user and to measure the distance and bearing to a pin. It is not sent to us or stored anywhere.

To delete an account: gear, then Account, then "Read what it removes and close the account", then the Delete button at the end of that answer. The same button is in Help, under "Closing your account".
```

---

## After it is live

- **What's New** for each update: write it once, under 500 characters, and
  paste the same text into both stores (the section above, and Release notes
  in [play-listing.md](play-listing.md)). The promotional text changes with it.
- **The privacy policy** names Stripe and Google Play as who takes payment.
  It gains Apple the day the App Store purchase ships, in the same change.
- **Universal links**, so links to app.halfstop.app open the app, need the
  Team ID in an `apple-app-site-association` file. See "Later: universal
  links" in [app-auth.md](app-auth.md).
