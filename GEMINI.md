# GEMINI.md - Project Context

This file provides instructional context for Gemini when working in the TOAST UI Editor codebase. This is based on the original web based TOAST UI Markdown Editor, but we are working to convert it to a desktop application using Tauri.

## Project Overview

**TOAST UI Editor** is a powerful GFM (GitHub Flavored Markdown) and WYSIWYG editor. It is built as a monorepo using Lerna and npm workspaces. The editor is highly extensible, supports multiple modes (Markdown and WYSIWYG), and provides wrappers for popular frontend frameworks like React and Vue.

### Key Technologies
- **Language**: TypeScript
- **Editor Engine**: [ProseMirror](https://prosemirror.net/)
- **Markdown Parser**: `@toast-ui/toastmark` (custom incremental parser)
- **Monorepo Tools**: Lerna, npm workspaces
- **Bundlers**: Webpack (IE support), Rollup (ESM/CJS), Snowpack (Dev server)
- **Testing**: Jest

### Directory Structure
- `apps/editor`: Core vanilla JavaScript/TypeScript editor.
- `apps/react-editor`: React wrapper.
- `apps/vue-editor`: Vue wrapper.
- `libs/toastmark`: Core Markdown parser and renderer.
- `plugins/`: Official plugins (chart, color-syntax, code-syntax-highlight, table-merged-cell, uml).
- `docs/`: Extensive documentation in English and Korean.

## Development Workflows

### Setup and Building
- **Install dependencies**: `npm install` (requires npm 7+ for workspaces support).
- **Build all packages**: `npm run build:all`.
- **Build specific package**: `npm run build <package_name>` (e.g., `npm run build editor`, `npm run build toastmark`).
  - *Note: Building `toastmark` is often a prerequisite for other builds.*
- **Development server**: `npm run serve editor` (uses Snowpack).
- **Legacy support server**: `npm run serve:ie editor` (uses Webpack).

### Testing and Linting
- **Run all tests**: `npm run test:all` or `jest`.
- **Run tests for specific package**: `npm run test <package_name>` (e.g., `npm run test editor`).
- **Lint all packages**: `npm run lint:all`.
- **Type checking**: `npm run test:types:all`.

## Architectural Insights

- **Editor Core**: The editor is built on top of ProseMirror. `apps/editor/src/editorCore.ts` and `apps/editor/src/editor.ts` are central entry points.
- **Markdown Parser**: `@toast-ui/toastmark` handles the incremental parsing of Markdown, ensuring high performance during live editing.
- **Extension System**: Features are often implemented as plugins in the `plugins/` directory.
- **CSS**: Styles are managed in `apps/editor/src/css/`.

## Coding Conventions

- **Commit Messages**: Follows a specific convention defined in `docs/COMMIT_MESSAGE_CONVENTION.md`.
- **Pull Request**: Contributions should be made via PRs to the `main` branch.
- **Styling**: Uses ESLint and Prettier for code formatting. Configuration is at the root.
- **Testing**: New features or bug fixes must include tests.

## Usage in Gemini CLI

When asked to implement features or fix bugs, prioritize:
1.  **Reproduction**: Use the examples in `apps/editor/examples/` or create a new test case in the relevant package.
2.  **Surgical Changes**: Modify the core packages (`apps/editor` or `libs/toastmark`) for base functionality, or create/modify plugins in `plugins/`.
3.  **Verification**: Always run `npm run test <package>` and `npm run lint` for the affected package.
