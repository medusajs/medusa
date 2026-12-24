const generatedgeneratedToolsSidebarSidebar = {
  "sidebar_id": "tools",
  "title": "Tools",
  "items": [
    {
      "loaded": true,
      "type": "link",
      "title": "Overview",
      "path": "/tools",
      "children": []
    },
    {
      "loaded": true,
      "type": "category",
      "title": "CLI Tools",
      "initialOpen": true,
      "description": "CLI tools help you setup Medusa, manage the database, and more.",
      "children": [
        {
          "loaded": true,
          "type": "link",
          "path": "/create-medusa-app",
          "title": "create-medusa-app",
          "children": []
        },
        {
          "loaded": true,
          "type": "sidebar",
          "sidebar_id": "medusa-cli",
          "title": "Medusa CLI",
          "childSidebarTitle": "Medusa CLI Reference",
          "initialOpen": true,
          "children": [
            {
              "loaded": true,
              "type": "link",
              "path": "/medusa-cli",
              "title": "Overview",
              "children": []
            },
            {
              "type": "separator"
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Commands",
              "autogenerate_path": "medusa-cli/commands",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/new",
                  "title": "new",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/develop",
                  "title": "develop",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/start",
                  "title": "start",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/user",
                  "title": "user",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/build",
                  "title": "build",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/bundle-analyze",
                  "title": "bundle:analyze",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/db",
                  "title": "db",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/lint",
                  "title": "lint",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/plugin",
                  "title": "plugin",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/exec",
                  "title": "exec",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/telemtry",
                  "title": "telemetry",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/medusa-cli/commands/codemod",
                  "title": "codemod",
                  "description": "",
                  "children": []
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "loaded": true,
      "type": "category",
      "title": "Developer Tools",
      "initialOpen": true,
      "description": "Developer tools facilitate the development of your Medusa application by providing utilities for linting and other uses.",
      "children": [
        {
          "loaded": true,
          "type": "sidebar",
          "sidebar_id": "lint",
          "title": "ESLint Plugin",
          "childSidebarTitle": "ESLint Plugin Reference",
          "initialOpen": true,
          "children": [
            {
              "loaded": true,
              "type": "link",
              "path": "/lint",
              "title": "Overview",
              "children": []
            },
            {
              "type": "separator"
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Rules",
              "autogenerate_path": "lint/rules",
              "initialOpen": true,
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/lint/rules",
                  "title": "ESLint Plugin Rules",
                  "description": "",
                  "children": [
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/admin-component-must-be-arrow-function",
                      "title": "admin-component-must-be-arrow-function",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/admin-env-vars-import-meta",
                      "title": "admin-env-vars-import-meta",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/admin-no-medusa-utils-import",
                      "title": "admin-no-medusa-utils-import",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/allow-fields-must-be-global-middleware",
                      "title": "allow-fields-must-be-global-middleware",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/authenticate-flag-name-and-type",
                      "title": "authenticate-flag-name-and-type",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/data-model-table-name-snake-case",
                      "title": "data-model-table-name-snake-case",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/import-from-framework-not-internal",
                      "title": "import-from-framework-not-internal",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/link-create-keys-modules-enum",
                      "title": "link-create-keys-modules-enum",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/link-no-cross-module-relationship",
                      "title": "link-no-cross-module-relationship",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/link-uses-linkable-properties",
                      "title": "link-uses-linkable-properties",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/loader-must-be-exported-in-module-definition",
                      "title": "loader-must-be-exported-in-module-definition",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/medusa-context-on-context-param",
                      "title": "medusa-context-on-context-param",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/middleware-must-call-next",
                      "title": "middleware-must-call-next",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/middlewares-file-location-and-name",
                      "title": "middlewares-file-location-and-name",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/module-name-snake-case",
                      "title": "module-name-snake-case",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-async-workflow-constructor",
                      "title": "no-async-workflow-constructor",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-conditional-expressions-in-workflow",
                      "title": "no-conditional-expressions-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-config-on-dynamic-ui-route",
                      "title": "no-config-on-dynamic-ui-route",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-console-log-in-workflow",
                      "title": "no-console-log-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-deprecated-remote-query-config",
                      "title": "no-deprecated-remote-query-config",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-direct-variable-mutation-in-workflow",
                      "title": "no-direct-variable-mutation-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-duplicate-step-id-in-workflow",
                      "title": "no-duplicate-step-id-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-if-in-workflow-constructor",
                      "title": "no-if-in-workflow-constructor",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-loops-in-workflow",
                      "title": "no-loops-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-mikroorm-direct-import",
                      "title": "no-mikroorm-direct-import",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-nested-when-in-workflow",
                      "title": "no-nested-when-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-new-date-in-workflow",
                      "title": "no-new-date-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-non-serializable-step-return",
                      "title": "no-non-serializable-step-return",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-reserved-default-properties-in-model",
                      "title": "no-reserved-default-properties-in-model",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-service-mutations-in-api-route",
                      "title": "no-service-mutations-in-api-route",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-spread-in-workflow",
                      "title": "no-spread-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-throw-in-transform",
                      "title": "no-throw-in-transform",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-trailing-slash-in-route-matcher",
                      "title": "no-trailing-slash-in-route-matcher",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-try-catch-in-workflow",
                      "title": "no-try-catch-in-workflow",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-wildcard-with-specific-fields",
                      "title": "no-wildcard-with-specific-fields",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/no-workflow-call-without-container",
                      "title": "no-workflow-call-without-container",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/prefer-allow-fields-middleware",
                      "title": "prefer-allow-fields-middleware",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/prefer-container-registration-keys",
                      "title": "prefer-container-registration-keys",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/prefer-link-over-remote-link",
                      "title": "prefer-link-over-remote-link",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/prefer-modules-enum",
                      "title": "prefer-modules-enum",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/prefer-workflow-event-over-module-event",
                      "title": "prefer-workflow-event-over-module-event",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/prices-in-major-units",
                      "title": "prices-in-major-units",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/primary-key-required",
                      "title": "primary-key-required",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/read-only-link-requires-field",
                      "title": "read-only-link-requires-field",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/route-dynamic-folder-syntax",
                      "title": "route-dynamic-folder-syntax",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/route-file-naming",
                      "title": "route-file-naming",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/route-handler-exports-uppercase",
                      "title": "route-handler-exports-uppercase",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/route-params-must-be-defined",
                      "title": "route-params-must-be-defined",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/scheduled-job-config-required",
                      "title": "scheduled-job-config-required",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/scheduled-job-default-export-async",
                      "title": "scheduled-job-default-export-async",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/scheduled-job-default-export-required",
                      "title": "scheduled-job-default-export-required",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/scheduled-job-name-unique",
                      "title": "scheduled-job-name-unique",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/scheduled-job-schedule-valid-cron",
                      "title": "scheduled-job-schedule-valid-cron",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/service-constructor-must-call-super",
                      "title": "service-constructor-must-call-super",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/service-methods-must-be-async",
                      "title": "service-methods-must-be-async",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/step-id-kebab-case",
                      "title": "step-id-kebab-case",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/step-must-return-step-response",
                      "title": "step-must-return-step-response",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/subscriber-config-export-required",
                      "title": "subscriber-config-export-required",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/subscriber-default-export-must-be-async",
                      "title": "subscriber-default-export-must-be-async",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/subscriber-default-export-required",
                      "title": "subscriber-default-export-required",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/ui-route-config-via-define-route-config",
                      "title": "ui-route-config-via-define-route-config",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/ui-route-file-name-page-tsx",
                      "title": "ui-route-file-name-page-tsx",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/ui-route-must-have-default-export",
                      "title": "ui-route-must-have-default-export",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/use-inject-manager-on-public-methods",
                      "title": "use-inject-manager-on-public-methods",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/use-medusa-error-not-generic-error",
                      "title": "use-medusa-error-not-generic-error",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/use-query-context-utility",
                      "title": "use-query-context-utility",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/use-validated-body-or-query",
                      "title": "use-validated-body-or-query",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/when-block-must-have-name",
                      "title": "when-block-must-have-name",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/widget-must-export-config",
                      "title": "widget-must-export-config",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/widget-must-have-default-export",
                      "title": "widget-must-have-default-export",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/widget-zone-must-be-string-literal",
                      "title": "widget-zone-must-be-string-literal",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/workflow-id-matches-export-or-filename",
                      "title": "workflow-id-matches-export-or-filename",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/workflow-must-return-workflow-response",
                      "title": "workflow-must-return-workflow-response",
                      "description": "",
                      "children": []
                    },
                    {
                      "loaded": true,
                      "type": "link",
                      "path": "/lint/rules/zod-import-source",
                      "title": "zod-import-source",
                      "description": "",
                      "children": []
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "loaded": true,
      "type": "category",
      "title": "SDKs",
      "initialOpen": true,
      "description": "SDKs help you build client applications, such as storefronts or admin dashboards, with Medusa. They're also useful when extending the Medusa Admin with widgets and UI routes.",
      "children": [
        {
          "loaded": true,
          "type": "sidebar",
          "sidebar_id": "js-sdk",
          "title": "JS SDK",
          "childSidebarTitle": "JS SDK Reference",
          "children": [
            {
              "loaded": true,
              "type": "link",
              "path": "/js-sdk",
              "title": "Overview",
              "children": []
            },
            {
              "loaded": true,
              "type": "link",
              "path": "/js-sdk/auth/overview",
              "title": "Authentication",
              "children": []
            },
            {
              "type": "separator"
            },
            {
              "loaded": true,
              "type": "category",
              "title": "auth Methods",
              "autogenerate_path": "/references/js_sdk/auth/Auth/methods",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/callback",
                  "title": "callback",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/createUser",
                  "title": "createUser",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/listProviders",
                  "title": "listProviders",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/login",
                  "title": "login",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/logout",
                  "title": "logout",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/refresh",
                  "title": "refresh",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/register",
                  "title": "register",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/resetPassword",
                  "title": "resetPassword",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/auth/updateProvider",
                  "title": "updateProvider",
                  "description": "",
                  "children": []
                }
              ]
            },
            {
              "loaded": true,
              "type": "category",
              "title": "store Methods",
              "autogenerate_path": "/references/js_sdk/store/Store/properties",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/cart",
                  "title": "cart",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/category",
                  "title": "category",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/collection",
                  "title": "collection",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/customer",
                  "title": "customer",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/fulfillment",
                  "title": "fulfillment",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/locale",
                  "title": "locale",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/order",
                  "title": "order",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/payment",
                  "title": "payment",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/product",
                  "title": "product",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/productOption",
                  "title": "productOption",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/store/region",
                  "title": "region",
                  "description": "",
                  "children": []
                }
              ]
            },
            {
              "loaded": true,
              "type": "category",
              "title": "admin Methods",
              "autogenerate_path": "/references/js_sdk/admin/Admin/properties",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/apiKey",
                  "title": "apiKey",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/auditLog",
                  "title": "auditLog",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/campaign",
                  "title": "campaign",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/claim",
                  "title": "claim",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/currency",
                  "title": "currency",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/customer",
                  "title": "customer",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/customerGroup",
                  "title": "customerGroup",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/draftOrder",
                  "title": "draftOrder",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/event",
                  "title": "event",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/exchange",
                  "title": "exchange",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/fulfillment",
                  "title": "fulfillment",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/fulfillmentProvider",
                  "title": "fulfillmentProvider",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/fulfillmentSet",
                  "title": "fulfillmentSet",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/inventoryItem",
                  "title": "inventoryItem",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/invite",
                  "title": "invite",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/layouts",
                  "title": "layouts",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/locale",
                  "title": "locale",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/module",
                  "title": "module",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/notification",
                  "title": "notification",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/order",
                  "title": "order",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/orderEdit",
                  "title": "orderEdit",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/payment",
                  "title": "payment",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/paymentCollection",
                  "title": "paymentCollection",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/plugin",
                  "title": "plugin",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/priceList",
                  "title": "priceList",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/pricePreference",
                  "title": "pricePreference",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/product",
                  "title": "product",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/productCategory",
                  "title": "productCategory",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/productCollection",
                  "title": "productCollection",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/productOption",
                  "title": "productOption",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/productTag",
                  "title": "productTag",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/productType",
                  "title": "productType",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/productVariant",
                  "title": "productVariant",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/promotion",
                  "title": "promotion",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/propertyLabel",
                  "title": "propertyLabel",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/rbacPolicy",
                  "title": "rbacPolicy",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/rbacRole",
                  "title": "rbacRole",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/refundReason",
                  "title": "refundReason",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/region",
                  "title": "region",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/reservation",
                  "title": "reservation",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/return",
                  "title": "return",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/returnReason",
                  "title": "returnReason",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/salesChannel",
                  "title": "salesChannel",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/search",
                  "title": "search",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/shippingOption",
                  "title": "shippingOption",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/shippingOptionType",
                  "title": "shippingOptionType",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/shippingProfile",
                  "title": "shippingProfile",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/stockLocation",
                  "title": "stockLocation",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/store",
                  "title": "store",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/taxProvider",
                  "title": "taxProvider",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/taxRate",
                  "title": "taxRate",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/taxRegion",
                  "title": "taxRegion",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/translation",
                  "title": "translation",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/upload",
                  "title": "upload",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/user",
                  "title": "user",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/views",
                  "title": "views",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/references/js-sdk/admin/workflowExecution",
                  "title": "workflowExecution",
                  "description": "",
                  "children": []
                }
              ]
            }
          ]
        },
        {
          "loaded": true,
          "type": "link",
          "title": "InstantSearch Adapter",
          "childSidebarTitle": "InstantSearch Adapter",
          "path": "/instantsearch",
          "children": [
            {
              "loaded": true,
              "type": "link",
              "path": "/instantsearch/examples/filtering-sorting-pagination",
              "title": "Filtering, Sorting, and Pagination",
              "children": []
            }
          ]
        },
        {
          "loaded": true,
          "type": "sidebar",
          "sidebar_id": "admin-components",
          "title": "Medusa Admin Components",
          "childSidebarTitle": "Admin Components Reference",
          "children": [
            {
              "loaded": true,
              "type": "link",
              "path": "/admin-components",
              "title": "Overview",
              "children": []
            },
            {
              "type": "separator"
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Components",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components",
                  "title": "Overview",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/action-menu",
                  "title": "Action Menu",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/combobox",
                  "title": "Combobox",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/conditional-tooltip",
                  "title": "Conditional Tooltip",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/configurable-data-table",
                  "title": "Configurable Data Table",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/country-select",
                  "title": "Country Select",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/data-grid",
                  "title": "Data Grid",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/display-id",
                  "title": "Display ID",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/empty-states",
                  "title": "Empty States",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/handle-input",
                  "title": "Handle Input",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/icon-avatar",
                  "title": "Icon Avatar",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/json-view-section",
                  "title": "JSON View Section",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/keybound-form",
                  "title": "Keybound Form",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/listicle",
                  "title": "Listicle",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/product-table-cells",
                  "title": "Product Table Cells",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/route-drawer",
                  "title": "Route Drawer",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/route-focus-modal",
                  "title": "Route Focus Modal",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/section-row",
                  "title": "Section Row",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/stacked-drawer",
                  "title": "Stacked Drawer",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/stacked-focus-modal",
                  "title": "Stacked Focus Modal",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/components/thumbnail",
                  "title": "Thumbnail",
                  "children": []
                }
              ]
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Layouts",
              "autogenerate_path": "/admin-components/layouts",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/layouts/layout-composer",
                  "title": "LayoutComposer",
                  "description": "",
                  "children": []
                }
              ]
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Hooks",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks",
                  "title": "Overview",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/customers",
                  "title": "Customers",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/data-table-helpers",
                  "title": "Data Table Hooks",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/orders",
                  "title": "Orders",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/price-preferences",
                  "title": "Price Preferences",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/product-variants",
                  "title": "Product Variants",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/products",
                  "title": "Products",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/promotions",
                  "title": "Promotions",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/regions",
                  "title": "Regions",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/sales-channels",
                  "title": "Sales Channels",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/shipping-options",
                  "title": "Shipping Options",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/store",
                  "title": "Store",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/use-combobox-data",
                  "title": "useComboboxData",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/use-date",
                  "title": "useDate",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/use-debounced-search",
                  "title": "useDebouncedSearch",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/use-query-params",
                  "title": "useQueryParams",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/hooks/users",
                  "title": "Users",
                  "children": []
                }
              ]
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Utilities",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/utilities",
                  "title": "Overview",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/utilities/addresses",
                  "title": "Addresses",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/utilities/form-validation",
                  "title": "Form Validation",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/utilities/money-and-currency",
                  "title": "Money & Currency",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/utilities/search",
                  "title": "Search Entities",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/utilities/table",
                  "title": "Table Utilities",
                  "children": []
                }
              ]
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Guides",
              "autogenerate_path": "/admin-components/guides",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/guides/container",
                  "title": "Container",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/guides/data-table",
                  "title": "Data Table",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/guides/forms",
                  "title": "Forms",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/guides/header",
                  "title": "Header",
                  "description": "",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/guides/table",
                  "title": "Table",
                  "description": "",
                  "children": []
                }
              ]
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Archive",
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/archive",
                  "title": "Overview",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/archive/action-menu",
                  "title": "Action Menu",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/archive/json-view-section",
                  "title": "JSON View",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/archive/section-row",
                  "title": "Section Row",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/archive/single-column-layout",
                  "title": "Single Column Layout",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/admin-components/archive/two-column-layout",
                  "title": "Two Column Layout",
                  "children": []
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "loaded": true,
      "type": "category",
      "title": "Storefront Starters",
      "initialOpen": true,
      "description": "A storefront starter is a storefront with the basic commerce features that you can use with your Medusa application. You can use it as-is or build on top of it. Learn more about building a storefront in the [Storefront Development](/storefront-development) documentation.",
      "children": [
        {
          "loaded": true,
          "type": "sidebar",
          "sidebar_id": "nextjs-starter",
          "title": "Next.js Starter Storefront",
          "children": [
            {
              "loaded": true,
              "type": "link",
              "path": "/nextjs-starter",
              "title": "Overview",
              "children": []
            },
            {
              "loaded": true,
              "type": "category",
              "title": "How-to Guides",
              "initialOpen": true,
              "children": [
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/nextjs-starter/guides/revalidate-cache",
                  "title": "Revalidate Cache",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/nextjs-starter/guides/remove-country-code",
                  "title": "Remove Country Code from URLs",
                  "children": []
                }
              ]
            },
            {
              "loaded": true,
              "type": "category",
              "title": "Tutorials",
              "autogenerate_tags": "nextjs+tutorial",
              "autogenerate_as_ref": true,
              "sort_sidebar": "alphabetize",
              "children": [
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Add Gift Message",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/gift-message",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/nextjs-starter/guides/storefront-returns",
                  "title": "Create Order Returns",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Customer Tiers",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/customer-tiers",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "First-Purchase Discount",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/first-purchase-discounts",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Generate Invoices",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/invoice-generator",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Implement Pre-Orders",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/preorder",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Implement Product Builder",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/product-builder",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Implement Product Rentals",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/product-rentals",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Megamenu and Category Banner",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/category-images",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Saved Payment Methods",
                  "path": "https://docs.medusajs.com/resources/how-to-tutorials/tutorials/saved-payment-methods",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "ref",
                  "title": "Ticket Booking Storefront",
                  "path": "https://docs.medusajs.com/resources/recipes/ticket-booking/example/storefront",
                  "children": []
                },
                {
                  "loaded": true,
                  "type": "link",
                  "path": "/nextjs-starter/guides/customize-stripe",
                  "title": "Use Stripe's Payment Element",
                  "children": []
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "loaded": true,
      "type": "external",
      "title": "Medusa UI",
      "path": "https://docs.medusajs.com/ui",
      "children": []
    }
  ]
}

export default generatedgeneratedToolsSidebarSidebar