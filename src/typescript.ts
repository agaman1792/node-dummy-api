import { failOn, type Issue } from './issues.ts';
import type { CompiledRoute } from './routes.ts';
import type { PlainKind, Shape } from './shape.ts';

export interface TypeOptions {
    /** Name each type after one record: `/users` becomes `User`. */
    readonly singular: boolean;
}

/** A name TypeScript takes unquoted, for a type or a field. */
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/**
 * Render one TypeScript interface per route, from the shapes its model
 * generates.
 *
 * A type is named after its route's path, or by the route's own `type`.
 *
 * @throws ConfigError when two routes end up with the same type name.
 */
export function renderTypes(routes: readonly CompiledRoute[], options: TypeOptions): string {
    const names = typeNames(routes, options);
    const declarations = routes.map(
        ({ path, shape }) => `/** A record of \`${path}\`. */\nexport interface ${names.get(path)} ${render(shape, '', names)}\n`,
    );
    return declarations.join('\n');
}

function typeNames(routes: readonly CompiledRoute[], { singular }: TypeOptions): Map<string, string> {
    const issues: Issue[] = [];
    const paths = new Map<string, string>();
    const names = new Map<string, string>();
    routes.forEach(({ path, type }, index) => {
        const name = type ?? nameOf(path, singular);
        const taken = paths.get(name);
        if (taken !== undefined) {
            issues.push({
                path: `api.routes[${index}].type`,
                message: `"${path}" and "${taken}" would both be named ${name}; give one a "type"`,
            });
        }
        paths.set(name, path);
        names.set(path, name);
    });
    failOn(issues);
    return names;
}

/** `/shop/order-items` becomes `ShopOrderItems`, or `ShopOrderItem`. */
function nameOf(path: string, singular: boolean): string {
    const words = path.split(/[^A-Za-z0-9]+/).filter(Boolean);
    const last = words.pop() ?? '';
    const name = [...words, singular ? singularOf(last) : last].map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('');
    // A type name cannot start with a digit.
    return /^\d/.test(name) ? `_${name}` : name;
}

/**
 * A regular English plural made singular. Irregular words come out wrong
 * ("movies" gives "movy"), which is what a route's `type` is for.
 */
function singularOf(word: string): string {
    if (/ies$/i.test(word)) return `${word.slice(0, -3)}y`;
    if (/(ss|sh|ch|x|z)es$/i.test(word)) return word.slice(0, -2);
    if (/(ss|us|is)$/i.test(word)) return word;
    return word.replace(/s$/i, '');
}

function render(shape: Shape, indent: string, names: ReadonlyMap<string, string>): string {
    switch (shape.kind) {
        case 'literal':
            return JSON.stringify(shape.value);
        case 'ref':
            return `${names.get(shape.to)}['id']`;
        case 'list': {
            const items = render(shape.items, indent, names);
            return shape.items.kind === 'union' ? `(${items})[]` : `${items}[]`;
        }
        case 'union':
            return shape.options.map((option) => render(option, indent, names)).join(' | ');
        case 'object': {
            const inner = `${indent}  `;
            const fields = Object.entries(shape.fields).map(([key, field]) => {
                const name = IDENTIFIER.test(key) ? key : JSON.stringify(key);
                return `${inner}${name}: ${render(field, inner, names)};\n`;
            });
            return fields.length > 0 ? `{\n${fields.join('')}${indent}}` : '{}';
        }
        default:
            return shape.kind satisfies PlainKind;
    }
}
