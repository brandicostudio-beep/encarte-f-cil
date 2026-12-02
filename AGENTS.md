<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Use Vitest imports and ES module imports in application tests; Bun-only imports and CommonJS require do not resolve TypeScript components in the configured test runner.

- Keep weekly editor history and per-photo geometry in weekly-only modules shared by preview and PNG export; this prevents validity regressions and export drift.

- Keep banner documents, history and local drafts in banner-only modules; consume flyer/catalog data read-only so banner editing never changes either flyer.
- Render banner preview and export with the same canvas renderer at native dimensions; this keeps neon, layer order and positioning identical in PNGs.
- Lazy-load browser background removal only on photo actions and store banner drafts in a separate IndexedDB; this avoids server dependencies and preserves large cutouts without changing flyer storage.
