import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  modules: ["@wxt-dev/module-react", "@wxt-dev/i18n/module"],
  srcDir: "src",
  imports: false,
  i18n: { localesDir: '../../packages/locales' },
  webExt: {
    chromiumArgs: ['--user-data-dir=/tmp/clickflow-dev-profile', '--window-size=1280,800', '--window-position=0,0', '--force-device-scale-factor=1.25'],
  },
  zip: {
    sourcesRoot: '../..',
    excludeSources: [
      "coverage/**",
      "apps/desktop/dist/**",
      "apps/desktop/out/**",
      "packages/capture-native/target/**",
      "mockups/**",
      "docs/**",
      ".claude/**",
      ".planning/**",
      ".worktrees/**",
      "CLAUDE.md",
      "AGENTS.md",
      "CONTRIBUTING.md",
    ],
  },
  alias: {
    '@clickflow/core': '../../packages/core/src',
    '@clickflow/ui': '../../packages/ui/src',
    '@/core': '../../packages/core/src',
    '@': 'src',
    canvg: '../../packages/core/src/export/empty.ts',
    html2canvas: '../../packages/core/src/export/empty.ts',
    dompurify: '../../packages/core/src/export/empty.ts',
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  hooks: {
    'build:manifestGenerated': (wxt, manifest) => {
      if (wxt.config.browser === 'firefox' && manifest.sidebar_action) {
        (manifest.sidebar_action as Record<string, unknown>).open_at_install = false;
        (manifest.sidebar_action as Record<string, unknown>).default_icon = 'icon32.png';
      }
    },
  },
  manifest: ({ browser }) => {
    const isFirefox = browser === 'firefox';
    return {
      key: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxiT4PbFb8vjHGtkGVtia7hDUnHJm3Zx0gknCFbDCkLwnRlR+2GEz6+uHYmo+MO801T2kr92S6ppksb+e98qWF9fz4ukNjbOpFYlz9q2rvE9TXzQwpOaBU6dYe6g0JsAKnEleOkCPe58K4HWUceKAvd+YRgnRMKrru4607Yp3n0Op7tBhkPBWDufUVvwG8tmiB13MUyBmXBrZ8YhoLsLK5PTBvmxHPtAPprE2MM9sk64QWs7H9aLCYmB0XrAfeXVq2jJ/Q9bl0H1pMO3z2e47bu9Dr5zS4yNGBxqzWwbW4ik1imj9cSQT6ZonFkZN4+rZcmLZTFEEKQ2K2o+VVRWjYwIDAQAB",
      name: "__MSG_app_store_title__",
      description: "__MSG_app_description__",
      default_locale: "en",
      permissions: [
        "storage",
        "activeTab",
        "tabs",
        "scripting",
        "unlimitedStorage",
        "webNavigation",
        ...(isFirefox ? [] : ["sidePanel", "offscreen", "nativeMessaging"]),
      ],
      ...(isFirefox
        ? { optional_host_permissions: ["<all_urls>"] }
        : {
            host_permissions: [
              "<all_urls>",
              "http://127.0.0.1/*",
              "http://127.0.0.1:8787/*",
              "http://localhost/*",
            ],
            minimum_chrome_version: "118",
          }),
      icons: {
        16: 'icon16.png',
        32: 'icon32.png',
        48: 'icon48.png',
        128: 'icon128.png',
      },
      action: {},
      web_accessible_resources: [
        {
          resources: ["recording-card.html", "_locales/*/messages.json"],
          matches: ["<all_urls>"],
          ...(isFirefox ? {} : { use_dynamic_url: true }),
        },
      ],
      commands: {
        "toggle-recording": {
          suggested_key: { default: "Alt+Shift+1" },
          description: "__MSG_desktop_shortcutRecord__",
        },
        "toggle-pause": {
          suggested_key: { default: "Alt+Shift+2" },
          description: "__MSG_desktop_shortcutPause__",
        },
        "capture-now": {
          suggested_key: { default: "Alt+Shift+3" },
          description: "__MSG_desktop_shortcutCapture__",
        },
      },
      ...(isFirefox
        ? {
            sidebar_action: {
              default_panel: "sidepanel.html",
              default_icon: "icon32.png",
              default_title: "ClickFlow",
              open_at_install: false,
            },
            browser_specific_settings: {
              gecko: {
                id: "clickflow@clickflow.local",
                strict_min_version: "128.0",
                data_collection_permissions: {
                  required: ["websiteActivity"],
                  optional: [
                    "websiteContent",
                    "personallyIdentifyingInfo",
                  ],
                },
              },
            },
          }
        : {
            side_panel: {
              default_path: "sidepanel/index.html",
            },
          }),
    };
  },
});
