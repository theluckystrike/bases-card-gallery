# Bases Card Gallery

Browse Obsidian Bases (`.base`) views and folder YAML frontmatter as a visual cover-image and property card gallery on desktop and mobile. The gallery resolves local cover images automatically from YAML `cover`, `image`, or `banner` fields or the first local embedded image in each note, without external services or network calls.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-card-gallery/HEAD/docs/bases-card-gallery.gif" alt="Browsing Reading List.base in Bases Card Gallery with live search and sort" width="720">

Free features read your `.base` filter trees and YAML frontmatter without changing any note on disk. Optional Pro features add Masonry and Compact Cover-Wall layouts, custom aspect-ratio and column-density controls, a 1-click Set Cover Image modal with Undo, status and tag color-coded pill rules, and standalone offline HTML gallery export.

## Features

### Automatic local cover images, search, and `.base` filtering

Run `Open card gallery` or select the grid ribbon icon to view any `.base` file, folder, or the entire vault. Each card shows the note cover image (or a clean title-initials placeholder when no image exists), note title, plain-text excerpt stripped of Markdown syntax, and up to 3 property badge pills. Filter cards in real time across titles, excerpts, paths, tags, and properties, sort by title or timestamps, evaluate `.base` `and`, `or`, and `not` filter trees locally, and click any card to open that note in a separate tab.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-card-gallery/HEAD/docs/gallery-grid-view.png" alt="Bases Card Gallery Grid view with cover images, excerpts, and property badge pills" width="720">

### Pro layouts, cover picker, pill colors, and offline HTML export

- Masonry and Compact Cover-Wall layouts switch from uniform Grid cards to natural-height Masonry flow or compact Cover-Wall tiles, with custom `16:9`, `4:3`, `1:1`, `3:4`, or `auto` aspect ratios and `compact`, `comfortable`, or `spacious` column density.
- 1-click Set Cover Image with Undo lets you select `Set cover` on any card (or run `Set cover image for active note (Pro)`) to browse local vault images with preview thumbnails and write YAML `cover:` atomically via `vault.process` while preserving CRLF or LF line endings. Run `Undo last cover image change (Pro)` to restore the previous value.
- Status and tag color-coded pill rules map property values or tags (for example `status=Done -> green` or `#priority -> purple`) to theme-aware pill colors.
- Standalone offline HTML gallery export writes the current filtered gallery as a self-contained HTML5 file in your vault with zero external assets.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-card-gallery/HEAD/docs/gallery-pro-masonry.png" alt="Pro Masonry layout with 4:3 cover ratio, compact density, and color-coded status pills" width="720">

### Interactive What Pro adds demos

Select What Pro adds in Settings (or run the `What Pro adds` command) to test Masonry and Cover-Wall previews, atomic YAML cover upsert with Undo, color-coded pill matching, and offline HTML export on in-memory sample notes without touching your vault.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-card-gallery/HEAD/docs/what-pro.png" alt="Interactive What Pro adds modal showing in-memory demos for layouts, cover upsert, pill rules, and HTML export" width="720">

## Install

1. Open Settings and go to Community plugins.
2. Select Browse, search for Bases Card Gallery, and select Install.
3. Enable Bases Card Gallery in your installed plugins list.

## Usage

1. Select the grid ribbon icon or run `Bases Card Gallery: Open card gallery` from the Command Palette.
2. Choose a `.base` file, vault folder, or the entire vault in the source dropdown.
3. Type in the search box to filter cards live, adjust the sort field and direction, and click any card to open the note in a separate tab.
4. With Pro active, switch between Grid, Masonry, and Cover-Wall, adjust cover aspect ratio and density, click `Set cover` on a card to update YAML `cover:` atomically, or select `Export HTML` to save a standalone offline gallery file in your vault.

## Settings

Open Settings and select Bases Card Gallery to configure default folder scope, cover property keys, up to 3 property badge keys, sort defaults, confirmation notices, Pro layout and aspect-ratio defaults, pill color rules, and the HTML export folder.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-card-gallery/HEAD/docs/settings-pro.png" alt="Bases Card Gallery settings tab with display defaults, Pro controls, and Pro catalog value card" width="720">

After a minor or major update, this plugin opens one What's new tab in the background. The tab and settings card suggest other NoteMods plugins and Zovo Chat and link to notemods.com for feedback ([privacy](https://notemods.com/privacy/)). The tab sends no data. Turn the tab off in Settings.

## FAQ

Does the free version modify my notes or `.base` files?

No. Free features only read cached metadata, `.base` filter definitions, and local vault image paths. Files are written only when you run a Pro `Set cover` action, `Undo last cover image change`, or `Export HTML`.

Does the gallery load remote image URLs from YAML frontmatter?

No. External `http://` and `https://` image URLs are ignored so browsing the gallery stays strictly offline and makes zero network requests.

How does the gallery find a cover image if `cover:` is not set?

It checks the configured YAML keys (`cover`, `image`, `banner`) in order, then scans the note body for the first local image embed (wikilink or Markdown image syntax), skipping YAML frontmatter, fenced code blocks, and inline code spans.

Does `Set Cover Image` preserve Windows CRLF line endings?

Yes. Atomic frontmatter updates detect `\r\n` vs `\n` and keep existing line endings and unrelated YAML keys intact.

## Payment, account and network

The core features are free. Pro features need a GitHub Sponsors sponsorship of theluckystrike: $5 a month or more, or $15 once. A total payment of $15 meets the payment requirement for Pro without further payment. Sign-in and the checks below still apply. Your notes stay readable and editable with or without Pro.

[One payment turns on Pro in every NoteMods plugin](https://notemods.com/pro/).

GitHub handles the payment. Sponsor at https://notemods.com/pro/go?p=bases-card-gallery&s=readme. You need no account for the free features. Pro needs the GitHub account that sponsors.

Until you select "Sign in with GitHub" in the settings, Bases Card Gallery makes no network requests. Sign in uses the GitHub device flow. Bases Card Gallery sends its public client ID and the scope `read:user` to `https://github.com/login/device/code` and shows you a code. While you enter the code at https://github.com/login/device, it asks `https://github.com/login/oauth/access_token` every few seconds to check the sign-in status. The scope permits profile reads only. GitHub needs this access to show the sponsorship tier. It grants no repository scope and no write access.

After sign in, Bases Card Gallery sends one query to `https://api.github.com/graphql`. It checks if the signed-in account sponsors theluckystrike. It asks for the tier and the total payment to theluckystrike. The plugin reuses a successful check for 7 days. Failed checks can retry after 6 hours. Select Refresh to request an earlier check. It sends no note content, file names or other vault data, and it has no telemetry.

After a successful check, Pro can work offline for up to 14 days. Sign out or a negative sponsorship answer turns Pro off. The plugin stores the GitHub token through the secret storage API of Obsidian. It does not put the token in its saved settings or its local sponsorship data. The local storage of this device keeps your GitHub login, the tier and the time of the last check. Sign out clears the token. You can also revoke the access in your GitHub settings, under Applications.

## Support

Visit the [GitHub repository](https://github.com/theluckystrike/bases-card-gallery) for source code, releases, and bug reports. Include your operating system, Obsidian version, sample frontmatter, and gallery settings when reporting an issue. Released under the MIT license.
