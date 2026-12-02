# Brand Setup & Team Sharing

Motion Graphics Maker ships with a clean **Default Neutral** palette and open-source fonts (**Source Sans 3** and **Source Serif 4**) so you can start exporting immediately. When you're ready to match your institution's visual identity, set up a **Brand Profile** in **Settings › Brands**.

## Creating Your Institution's Brand Profile

1. Click the **Settings** cog (`⚙`) in the top-right bar and stay on the **Brands** section.
2. Click **+ New brand profile** (or **Duplicate & edit** on Default Neutral).
3. **Brand name & support contact:** Enter your institution or faculty name (e.g., *University of Example*). The optional support contact appears in the **Version › Copy debug info** menu so editors know who to contact for help.
4. **Brand colours (up to 16 swatches) & dark text colour:**
   - Pick each hex colour and give it a readable name.
   - Leave **Ink** on **Auto** to automatically choose white or dark text using WCAG contrast luminance, or force **White** / **Dark** per swatch.
   - Optionally set your brand's **Dark text colour** (used for words, rules, and accents on White and other light backgrounds; defaults to `#1C1E21`).
5. **Typography:**
   - Choose your default Sans and Serif fonts from the bundled **Source Sans 3** / **Source Serif 4** or any font installed on your Mac, pin favourite fonts to the graphic Font picker, and optionally show all installed Mac fonts.
6. **Backgrounds & optional watermark:**
   - Add one or more named **Custom background sets** (for example, a plain branded backdrop and an alternative patterned variant). Each set can use a single fallback image for all colours or per-colour images (use **Upload multiple…** to auto-match filenames like `bg-blue.png` to your colour swatches).
   - Full-frame background images are anchored to the bottom-right corner inside side panels and pop-up boxes so corner artwork stays visible at full scale.
   - Choose your **Default background style** (**Subtle gradient**, **Solid colour**, or any of your named custom background sets) — new graphics open on this background automatically.
   - Optionally upload a **Corner watermark** (transparent PNG/SVG with adjustable corner, width, and opacity). Editors can toggle the watermark on/off per graphic from the Stage card.
7. **Logos:**
   - Upload transparent PNG or SVG files for **Primary** and (optionally) **Secondary**, each with a version **for light backgrounds** (dark text/artwork, used on White and light swatches) and one **for dark backgrounds** (white/light artwork, used on dark brand colours).
   - The app measures each logo's drawn edges, so it's placed by the logo itself. Editors add it to any graphic as a **Logo** extra, or as a piece in the Slide Rebuilder, and it picks the version for the colour.
8. Click **Save & use**. Every graphic updates immediately.

## Sharing a Brand Pack (`.mgmbrand.zip`)

To distribute your institution's brand to colleagues who don't share a Team Folder:

1. Open **Settings › Brands** and click **Export pack** on your Brand Profile. This downloads `<brand-id>.mgmbrand.zip` containing `brand.json` plus all uploaded logos, backgrounds, watermark, and fonts.
2. Send the `.mgmbrand.zip` file to colleagues.
3. Colleagues open **Settings › Brands** → **Import Brand Pack…** and select the zip file.

## Setting Up a Team Folder (Optional)

If your media team uses **SharePoint / OneDrive**, **Google Drive**, **Dropbox**, or a mounted **SMB/NAS** share:

1. Create an empty folder inside your synced team drive (e.g. `MotionGraphicsMaker-Team`).
2. Each editor opens **Settings › Team Folder**, clicks **Choose…**, selects that folder, optionally enters a **Team support contact** (shown in **Version › Copy debug info**), and clicks **Save Team settings**.

Once configured, three things sync automatically across the team:

- **Shared Brand Profiles** (`brands/`) — a brand on your Mac goes to the team with **Share with team** on its card in **Settings › Brands** (import a pack first if you have one); it then appears in every editor's brand list. Change your copy and press **Update team copy** to pass the change on.
- **Team Templates** (`templates/`) — look-only or full-content templates shared across the team, with non-destructive `.history` backups on edits/deletes.
- **Team Graphics** (`graphics/`) — every export's settings and images are copied up safely so any teammate can click **Team graphics…** to open and version another editor's graphic.
