---
"@medusajs/settings": patch
---

fix(settings): merge newly registered default-visible columns into saved system default views

A system default view saved before a `defaultVisible: true` computed column was registered never shows that column, because the dashboard only renders columns present in the saved `column_order` / `visible_columns`. `getActiveViewConfiguration` and `getSystemDefaultViewConfiguration` now merge such columns into the view at read time, honoring a configured `defaultFieldOrdering` (or appending at the end when the view was manually reordered) without ever re-adding columns the user explicitly hid.
