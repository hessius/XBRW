import {xbloomEntry} from "@/library/importDecoration";
import {estimateGrind} from "@/library/recipeConversion/grindEstimate";
import {linesFromText} from "@/library/recipeConversion/plainText";
import {recipeFromText, type ConversionSource, type RecipeReading} from "@/library/recipeConversion/recipeFromText";
import {fetchPage, linkIn, textOfPage} from "@/library/recipeConversion/webPage";
import {brewProblems} from "@/library/cardLimits";

function convert(text: string, source: ConversionSource = "text", name?: string): RecipeReading {
    const reading = recipeFromText(linesFromText(text),
        {machineModel: "studio", temperatureUnit: "C", source, name});
    if (reading === null) throw new Error("nothing was read");
    return reading;
}
function convertPage(html: string): RecipeReading {
    const page = textOfPage(html);
    return convert(page.text, "website", page.title);
}
const volumes = (reading: RecipeReading) => reading.recipe.pours.map((pour) => pour.volume);
const doubts = (reading: RecipeReading) => reading.checks.join(" ");

describe("a grind in words", () => {
    it.each([
        ["medium-coarse", 62, 28], ["Medium Coarse, like sea salt", 62, 28], ["medium", 50, 25],
        ["medium-fine", 42, 20], ["finely", 35, 14], ["coarse", 72, 30],
        ["medium to medium-coarse", 56, 27], ["700 microns", 50, 25], ["900µm", 62, 28]
    ])("reads %s", (text, studio, original) => {
        expect(estimateGrind(text, "studio")).toBe(studio);
        expect(estimateGrind(text, "original")).toBe(original);
    });

    it.each(["extra fine", "24 clicks", "slightly finer than usual", ""])("makes nothing of %j", (text) => {
        expect(estimateGrind(text, "studio")).toBeUndefined();
    });

    it.each([
        "15 g coffee, medium-coarse grind", "15 g of medium-coarse ground coffee",
        "Grind 15 g of coffee medium-coarse", "Grind size: medium-coarse"
    ])("finds it in %j", (line) => {
        expect(convert(`${line}\nWater 250 g\nBloom 50 g\nPour 200 g`).recipe.grindSize).toBe(62);
    });

    it("keeps the words when they stand beside another grinder's clicks", () => {
        const reading = convert("Coffee 15 g\nWater 250 g\nGrind: medium-fine (Comandante 24 clicks)");
        expect(reading.recipe.grindSize).toBe(42);
    });
});

describe("copied text", () => {
    it("reads a guide written in sentences", () => {
        const reading = convert([
            "Weekend V60", "Use 15g coffee, ground medium-fine, and 250g water at 95°C / 203°F.",
            "1. Rinse the paper filter with hot water.", "2. Add the coffee and tare the scale.",
            "3. Bloom: Pour 60g of water to wet the grounds, then wait 30 seconds.",
            "4. Slowly pour the remaining water in small circles.", "5. Let the water drain through."
        ].join("\n"));
        expect(reading.recipe.name).toBe("Weekend V60");
        expect(reading.recipe.dosage).toBe(15);
        expect(volumes(reading)).toEqual([60, 190]);
        expect(reading.recipe.pours[0].pauseTime).toBe(30);
        expect(reading.recipe.pours[0].temperature).toBe(95);
    });

    it("says so when the rest of the water has no amount", () => {
        const reading = convert("Coffee 15 g\nBloom 45 g\nPour the remaining water");
        expect(volumes(reading)).toEqual([45]);
        expect(doubts(reading)).toContain("the remaining water");
    });

    it("keeps two blooms in one recipe", () => {
        const reading = convert("15 g coffee\n250 g water\nFirst bloom: pour 50 g, wait 30 seconds\n"
            + "Second bloom: pour another 50 g, wait 30 seconds\nPour the remaining 150 g");
        expect(volumes(reading)).toEqual([50, 50, 150]);
        expect(doubts(reading)).not.toContain("more than one recipe");
    });

    it("reads a Markdown table", () => {
        const reading = convert("Coffee 18 g\n| Time | Total water |\n|---|---|\n| 0:00 | 50 g |\n| 0:45 | 180 g |\n| 1:30 | 300 g |");
        expect(volumes(reading)).toEqual([50, 130, 120]);
    });

    it("calls it text, and marks where the recipe came from", () => {
        const reading = convert("Coffee 15 g\nWater 250 g");
        expect(reading.recipe.source).toBe("text");
        expect(doubts(reading)).toContain("Not in the text");
        expect(doubts(reading)).not.toContain("picture");
    });
});

const SHOP = `<!doctype html><html><head><title>Guji Natural | North Roasters</title>
<style>.a{content:"Dose 99 g"}</style><script>var x = "<div>Pour 500 g</div>";</script></head><body>
<nav><ul>${"<li><a href='#'>Coffee</a></li>".repeat(20)}</ul></nav>
<main><h1>Guji <em>Natural</em></h1><p>&euro; 18.00</p><p>250 g bag, roasted weekly</p><button>Add to cart</button>
${"<p>Grown by a family in the south, and dried slowly on raised beds.</p>".repeat(12)}
<h2>How we brew it</h2>
<div><span>Dose</span><span>15 g</span></div><div><span>Water</span><span>250 g</span></div>
<div><span>Temperature</span><span>96&deg;C</span></div><div><span>Grind</span><span>Medium-fine</span></div>
<ol><li>0:00 &ndash; pour 60g</li><li>0:45 &ndash; pour up to 155g</li><li>1:30 &ndash; pour up to 250g</li></ol>
${"<p>Every order leaves the roastery on a Tuesday.</p>".repeat(4)}
<h3>You may also like</h3><div>Sidamo 250 g <b>$ 19</b></div><div>Huila 500 g <b>$ 30</b></div></main>
<footer>Pour 900 g</footer></body></html>`;

describe("a web page", () => {
    it("finds the recipe between the shop's own figures", () => {
        const reading = convertPage(SHOP);
        expect(reading.recipe.name).toBe("Guji Natural");
        expect(reading.recipe.source).toBe("website");
        expect(reading.recipe.dosage).toBe(15);
        expect(volumes(reading)).toEqual([60, 95, 95]);
        expect(reading.recipe.pours[0].temperature).toBe(96);
        expect(reading.recipe.grindSize).toBe(42);
        expect(brewProblems(reading.recipe).filter((problem) => !problem.startsWith("The stages pour"))).toEqual([]);
    });

    it("reads a table whose cells hold paragraphs", () => {
        const page = textOfPage("<table><tr><th>Time</th><th>Water</th></tr>"
            + "<tr><td><p>0:00</p></td><td><p>50 g</p></td></tr><tr><td><p>0:40</p></td><td><p>200 g</p></td></tr></table>");
        const rows = linesFromText(page.text);
        expect(rows.map((line) => line.text)).toEqual(["Time", "Water", "0:00", "50 g", "0:40", "200 g"]);
        expect(rows[2].y).toBe(rows[3].y);
    });

    it("stops at the second recipe and says so", () => {
        const reading = convertPage("<h1>Guides</h1><h2>V60</h2><p>Coffee 15 g</p><p>0:00 Bloom 50 g</p><p>0:45 Pour to 250 g</p>"
            + "<h2>Chemex</h2><p>Coffee 30 g</p><p>0:00 Bloom 90 g</p><p>0:45 Pour to 500 g</p>");
        expect(volumes(reading)).toEqual([50, 200]);
        expect(reading.recipe.dosage).toBe(15);
        expect(doubts(reading)).toContain("more than one recipe");
    });

    it("survives a page that never closes what it opens", () => {
        expect(textOfPage("<nav><p>Dose 15 g<div>5 < 6 & 7").text).toContain("Dose 15 g");
        expect(textOfPage("a <!-- never closed").text).toBe("a ");
        expect(textOfPage("&#xffffffff; &#0; &nope;").text).toContain("&nope;");
    });

    it("takes a hostile page without stalling", () => {
        const start = Date.now();
        textOfPage("<nav>".repeat(3000));
        textOfPage("<h1 ".repeat(20000));
        expect(Date.now() - start).toBeLessThan(3000);
    });
});

describe("links", () => {
    it.each([
        ["https://roaster.com/guji", "https://roaster.com/guji"],
        ["http://roaster.com/a?b=1#c", "https://roaster.com/a?b=1#c"],
        [" roaster.co.uk/guji ", "https://roaster.co.uk/guji"]
    ])("%s is one", (text, url) => expect(linkIn(text)).toBe(url));

    it.each(["15.5", "Dose 15 g", "ETH120", "see roaster.com", "javascript:alert(1)", "file:///etc/passwd", ""])(
        "%j is not", (text) => expect(linkIn(text)).toBeUndefined());
});

describe("fetching", () => {
    const original = global.fetch;
    afterEach(() => { global.fetch = original; });
    const answer = (body: string, type = "text/html; charset=utf-8", ok = true) => {
        const mock = jest.fn(async () => ({ok, headers: {get: () => type}, text: async () => body}));
        global.fetch = mock as unknown as typeof fetch;
        return mock;
    };

    it("sends no cookies", async () => {
        const mock = answer(SHOP);
        expect((await fetchPage("https://roaster.com")).title).toBe("Guji Natural");
        expect(mock).toHaveBeenCalledWith("https://roaster.com", expect.objectContaining({credentials: "omit"}));
    });

    it.each([
        ["application/pdf", true, "notAPage"], ["text/html", false, "unreachable"]
    ])("refuses %s with ok %s", async (type, ok, reason) => {
        answer("", type, ok);
        await expect(fetchPage("https://roaster.com")).rejects.toMatchObject({reason});
    });

    it("calls a lost connection unreachable", async () => {
        global.fetch = jest.fn(async () => { throw new TypeError("Network request failed"); });
        await expect(fetchPage("https://roaster.com")).rejects.toMatchObject({reason: "unreachable"});
    });
});

describe("xBloom's own", () => {
    it.each(["https://share-h5.xbloom.com/r?id=abc", "ETH120", " https://xbloom.com/?id=1 "])("%j goes to Import", (text) => {
        expect(xbloomEntry(text)).not.toBeNull();
    });
    it.each(["https://roaster.com/p?id=12", "https://notxbloom.com/?id=12", "Dose 15 g"])("%j does not", (text) => {
        expect(xbloomEntry(text)).toBeNull();
    });
});
