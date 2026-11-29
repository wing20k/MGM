import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  brandFontFamilies,
  brandSansFont,
  brandSerifFont,
  DEFAULT_BRAND,
  makeFontStack,
  primaryFontFamily,
  setActiveBrand,
  setActiveFontOverride,
} from "../src/brand";

describe("Brand font helpers", () => {
  it("extracts primary font family cleanly from CSS stacks", () => {
    assert.equal(primaryFontFamily(DEFAULT_BRAND.fonts.sans), "Source Sans 3");
    assert.equal(primaryFontFamily(DEFAULT_BRAND.fonts.serif), "Source Serif 4");
    assert.equal(primaryFontFamily("Georgia, serif"), "Georgia");
    assert.equal(primaryFontFamily("'Avenir Next', Helvetica, sans-serif"), "Avenir Next");
    assert.equal(primaryFontFamily(""), "");
  });

  it("builds safe CSS stacks for multi-word and single-word fonts", () => {
    const sans = makeFontStack("Avenir Next", "sans");
    assert.match(sans, /^"Avenir Next", /);
    assert.match(sans, /sans-serif$/);

    const serif = makeFontStack("Georgia", "serif");
    assert.match(serif, /^Georgia, /);
    assert.match(serif, /serif$/);
  });

  it("collects unique brand font families with uploaded fonts first", () => {
    const brand = {
      ...DEFAULT_BRAND,
      fonts: {
        ...DEFAULT_BRAND.fonts,
        files: [
          { family: "Custom Display", file: "/brand-assets/local/x/a.woff2", weight: "700" },
          { family: "Custom Display", file: "/brand-assets/local/x/b.woff2", weight: "400" },
          { family: "Custom Body", file: "/brand-assets/local/x/c.woff2", weight: "400" },
        ],
      },
    };
    assert.deepEqual(brandFontFamilies(brand), ["Custom Display", "Custom Body", "Source Sans 3", "Source Serif 4"]);
  });

  it("applies and clears per-graphic font overrides without mutating active brand", () => {
    setActiveBrand(DEFAULT_BRAND);
    setActiveFontOverride("");
    assert.equal(brandSansFont(), DEFAULT_BRAND.fonts.sans);
    assert.equal(brandSerifFont(), DEFAULT_BRAND.fonts.serif);

    setActiveFontOverride("Futura");
    assert.match(brandSansFont(), /^Futura, /);
    assert.match(brandSerifFont(), /^Futura, /);

    setActiveFontOverride(null);
    assert.equal(brandSansFont(), DEFAULT_BRAND.fonts.sans);
    assert.equal(brandSerifFont(), DEFAULT_BRAND.fonts.serif);
  });
});
