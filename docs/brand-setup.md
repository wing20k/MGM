# Brand Setup & Team Sharing

Motion Graphics Maker ships with a clean **Default Neutral** palette and open-source fonts (**Source Sans 3** and **Source Serif 4**) so you can start exporting immediately. When you're ready to match your institution's visual identity, set up a **Brand Profile** in **Settings › Brands**.

## Creating Your Institution's Brand Profile

1. Click the **Settings** cog (`⚙`) in the top-right bar and stay on the **Brands** section.
2. Click **+ New brand profile** (or **Duplicate & edit** on Default Neutral).
3. **Brand name & support contact:** Enter your institution or faculty name (e.g., *University of Example*). The optional support contact appears in the **Version › Copy debug info** menu so editors know who to contact for help.
4. **Brand colours (up to 16 swatches):**
   - Pick each hex colour and give it a readable name.
   - Leave **Ink** on **Auto** to automatically choose white or dark text using WCAG contrast luminance, or force **White** / **Dark** per swatch.
5. **Typography:**
   - Keep the bundled **Source Sans 3** / **Source Serif 4**, type a font already installed on your team's Macs, or click **Upload font (.woff2 / .ttf / .otf)…** to embed licensed institutional font files right inside the Brand Profile.
   - After uploading, click **Use as Sans** or **Use as Serif** next to the uploaded font.
6. **Backgrounds & optional watermark:**
   - Choose your default background style (**Subtle gradient**, **Solid colour**, or **Custom image**).
   - Optionally upload a **Custom background image** (PNG/JPEG/WebP) and/or a **Corner watermark** (transparent PNG/SVG with adjustable corner, width, and opacity). Editors can toggle the watermark on/off per graphic from the Stage card.
7. **Logos:**
   - Upload transparent PNG or SVG files for **Primary**, **Secondary**, and **Corner bug** (plus optional light-background variants for use on White).
   - The app automatically measures the exact visible bounds of each logo so lockups and corner bugs align consistently.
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

- **Shared Brand Profiles** (`brands/`) — any brand saved to *Team Folder (shared)* appears in every editor's header brand switcher.
- **Team Templates** (`templates/`) — look-only or full-content templates shared across the team, with non-destructive `.history` backups on edits/deletes.
- **Team Graphics** (`graphics/`) — every export's settings and images are copied up safely so any teammate can click **Team graphics…** to open and version another editor's graphic.
