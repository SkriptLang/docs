import {defineCollection} from 'astro:content';
import {glob, type Loader} from 'astro/loaders';
import {docsLoader, i18nLoader} from '@astrojs/starlight/loaders';
import {docsSchema, i18nSchema} from '@astrojs/starlight/schema';
import { autoSidebarLoader } from 'starlight-auto-sidebar/loader'
import { autoSidebarSchema } from 'starlight-auto-sidebar/schema'
import {asReferenceLink} from "./components/syntaxes/documentation.ts";

// function for creating a loader for syntax files
function syntaxesLoader(name: string, path: string) : Loader {
    return {
        name: name,
        async load(context) {
            context.store.clear();
            await glob({
                pattern: '*.json',
                base: path,
                generateId: ({ entry }) => {
                    return entry.substring(0, entry.lastIndexOf('.'));
                }
            }).load(context);
            for (const [_, entry] of context.store.entries()) {
                await insertRendered(entry.data, context.renderMarkdown);
            }
        }
    };
}

// utility function for recursively inserting rendered descriptions
const DOCS_REF_PATTERN = /\[(.+?)]\(docs:.+?\/(.+?)\)/g
async function insertRendered(object: any, renderMarkdown: any) {
    const children = Object.keys(object);
    if (children.some(child => child === 'description')) {
        let description = object.description as string;
        description = description.replace(DOCS_REF_PATTERN, (_, group1: string, group2: string) => {
            return `<a class='docs-ref' href='${asReferenceLink(group2)}'>${group1}</a>`;
        });
        object.rendered = await renderMarkdown(description);
    } else {
        children.forEach(child => {
            const childObject = object[child];
            if (typeof childObject === 'object') {
                insertRendered(childObject, renderMarkdown);
            }
        });
    }
}

// we won't have 10 prereleases
const skriptReleases = await fetch('https://api.github.com/repos/SkriptLang/Skript/releases?per_page=10', {
        headers: {
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'SkriptLang',
        },
    }).then(response => {
        if (!response.ok) {
            throw new Error("Failed to fetch versions... aborting");
        }
        return response.json();
    });

export const collections = {
	docs: defineCollection({
        loader: docsLoader(),
        schema: docsSchema(),
    }),
    i18n: defineCollection({
        loader: i18nLoader(),
        schema: i18nSchema()
    }),
    autoSidebar: defineCollection({
        loader: autoSidebarLoader(),
        schema: autoSidebarSchema(),
    }),
    syntaxes: defineCollection({
        loader: syntaxesLoader('syntaxes', './src/assets/syntaxes/')
    }),
    addonSyntaxes: defineCollection({
        loader: syntaxesLoader('addonSyntaxes', './src/assets/syntaxes/addons/')
    }),
    skriptReleasesJson: defineCollection({
       loader: () => {
           let order = 0;
           return skriptReleases.map((release: any) => ({
               ...release,
               id: release.id.toString(),
               order: order++,
           }));
       }
    }),
    githubReleaseBodies: defineCollection({
       loader: function releaseLoader() {
           return {
               name: 'githubReleaseBodies',
               async load({ renderMarkdown, store }) {
                   store.clear();

                   const entries = {
                       'Skript/latest': skriptReleases[0],
                       'Skript/latestStable': skriptReleases.find((entry: any) => !entry.prerelease)!,
                   }

                   for (const [id, data] of Object.entries(entries)) {
                       let body = data.body;
                       // TODO this is very questionable
                       body = '##' + body.substring(0, body.indexOf('Happy Skripting!') + 16);
                       store.set({
                           id: id,
                           data: {
                               tag_name: data.tag_name,
                               prerelease: data.prerelease,
                               url: data.html_url,
                               download_url: data.assets[0].browser_download_url,
                           },
                           rendered: await renderMarkdown(body),
                       });
                   }
               },
           } satisfies Loader;
       }()
    }),
};
