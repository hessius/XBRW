# Recipe from a photo or screenshot (#309)

Status: built for 2.4.0, not yet tried on a phone. Base: `develop` at `a3bee8f`.
The native code has not been compiled: the session that wrote it had neither
Xcode nor the Android SDK.

## Flow

New recipe, FROM A PHOTO, then a photo or a chosen picture. The sheet shows what
was found and asks coffee or tea, because the editor cannot turn one into the
other. OPEN IN EDITOR opens an unsaved draft under a card headed CHECK AGAINST
THE PICTURE. Until CHECKED is pressed, save, brew, write, share, duplicate and
Easy Mode are all shut. Save is shut too, since a saved recipe can be brewed from
the library, where nothing would say it was never checked.

## Reading

`modules/recipe-text` is a local Expo module: Apple Vision on iOS, ML Kit's
bundled Latin model on Android. It returns text with boxes and nothing else.
`library/recipePhoto` turns that into a recipe with rules, in plain TypeScript:
`textLines` (rows and columns), `readFields` (dose, water, ratio, grind),
`readSteps` (pours), `recipeFromText` (the recipe and its list of doubts).

Rules that matter:

- A value is read, or it is on the list to check. Defaults are named as such.
- Grind never converts. A number for another grinder, or for the other xBloom,
  is quoted and not used.
- Pours or running totals: the stated total decides, then a drinkable ratio. In
  the second case, and when neither helps, the reading is on the list.
- Stages that do not match dose times ratio are left unmatched, so the editor's
  own banner and AUTO FIX deal with it.

## Decisions

- **The camera on Android.** `expo-image-picker` declares CAMERA, and with CAMERA
  in the manifest the BrewMind browser refuses to open its own camera. It is
  blocked in `app.json`, and the module hands the photo to the camera app instead.
- **Google's usage figures.** ML Kit reports usage to Google, against the app's
  "no analytics" text. The screen and PRIVACY.md now say so. Jesper has been asked
  to choose between this, iPhone only, and an open-source reader on Android.
- **No language model.** Rules can be tested and say what they were unsure of.
- An app built without the module does not show the door.

## Open

- Accuracy on real bags and screenshots is unknown. COPY THE TEXT THAT WAS READ
  gives the text with its boxes, which can go into the tests as a fixture.
- Compile and run on an iPhone and an Android phone. On Android, also open the
  camera inside BrewMind, and check that the merged manifest has no CAMERA.
- An Android phone that ends the app while the camera is open loses the photo.
- Only Latin script, and labels in English.
