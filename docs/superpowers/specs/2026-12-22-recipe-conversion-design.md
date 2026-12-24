# Convert a recipe: website, text, photo or PDF (#309)

Status: built for 2.4.0. Base: `develop` at `a3bee8f`. The photo part has been on
Jesper's iPhone since 2026-12-23. Asked for on 2026-12-23: every source through
one door, and a suggested grind where the source only has words.

## Flow

New recipe, CONVERT A RECIPE. One field takes a link or text, and the app works
out which; CAMERA, PHOTOS and PDF are under it. A web page shared to XBRW++ that
is not xBloom's opens the same sheet. xBloom's own links and pod codes go to
Import instead, which gets the exact recipe.

The sheet shows what was found and asks coffee or tea, because the editor cannot
turn one into the other. OPEN IN EDITOR opens an unsaved draft under a card headed
CHECK AGAINST THE SOURCE. Until CHECKED is pressed, save, brew, write, share,
duplicate and Easy Mode are all shut. Save is shut too, since a saved recipe can
be brewed from the library, where nothing would say it was never checked.

## Reading

Every source becomes the same thing, lines of text with a box each, and one parser
reads them all.

- **Photo**: `modules/recipe-text`, a local Expo module. Apple Vision on iOS, ML
  Kit's bundled Latin model on Android.
- **PDF**: the same module draws up to ten pages and reads each as a picture, so a
  scan and a digital file take one path on both systems.
- **Text**: `plainText` gives each line a row.
- **Website**: `webPage` fetches the page with no cookies and takes its words out.
  Nothing on it is run or loaded. `brewPart` then keeps the one stretch that is
  about brewing, or a 250 g bag would be read as a pour.

`library/recipeConversion` is plain TypeScript: `textLines` (rows and columns),
`readFields` (dose, water, ratio, grind), `readSteps` (pours), `recipeFromText`
(the recipe and its list of doubts).

Rules that matter:

- A value is read, or it is on the list to check. Defaults are named as such.
- Grind numbers never convert. One for another grinder, or for the other xBloom,
  is quoted and not used.
- Grind words get a suggestion, named as an estimate (`grindEstimate`). Studio and
  Original have separate figures. They are judgement, set inside xBloom's own
  bands and the range of its published recipes. Two published charts for the
  Studio differ by about twenty steps, so neither was copied.
- A clock that goes back, or a bloom after the pours, starts another recipe. Only
  the first is kept, and the list says so.
- Pours or running totals: the stated total decides, then a drinkable ratio. In
  the second case, and when neither helps, the reading is on the list.
- Stages that do not match dose times ratio are left unmatched, so the editor's
  own banner and AUTO FIX deal with it.

## Decisions

- **The camera on Android.** `expo-image-picker` declares CAMERA, and with CAMERA
  in the manifest the BrewMind browser refuses to open its own camera. It is
  blocked in `app.json`, and the module hands the photo to the camera app instead.
- **Google's usage figures.** ML Kit reports usage to Google, against the app's
  "no analytics" text. The screen and PRIVACY.md now say so. Jesper chose
  this on 2026-12-22 over iPhone only and an open-source reader on Android.
- **No language model.** Rules can be tested and say what they were unsure of.
- An app built without the module still takes links and text.

## Open

- The grind figures need tasting. They are one table.
- A page that only fills in its text by script reads as empty. The sheet says to
  copy the text or use a screenshot.
- A bag with only origin and tasting notes has no recipe in it. Suggesting one is a
  separate feature for a later version.
- Accuracy on real bags and screenshots is unknown. COPY THE TEXT THAT WAS READ
  gives the text with its boxes, which can go into the tests as a fixture.
- Run on an iPhone and an Android phone. On Android,
  also open the camera inside BrewMind.
- An Android phone that ends the app while the camera is open loses the photo.
- Only Latin script, and labels in English.
