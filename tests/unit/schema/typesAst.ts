/**
 * Utilidades de prueba: enumeran con el compilador de TypeScript las hojas de `AppState` (y de cualquier interfaz de
 * types.ts) y resuelven rutas de resultados. No es una prueba: lo importan params.test.ts e inventory.test.ts.
 */
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const ROOT = resolve(__dirname, '../../..');
export const TYPES_FILE = resolve(ROOT, 'types.ts');

export interface Leaf {
  /** Ruta del registro: 'roomDimensions.length', 'towers[].distance', 'beamformingConfig.frequencies'. */
  path: string;
  /** Valores literales si el tipo es una unión de literales (enum). */
  literals?: (string | number | boolean)[];
  /** Tipo base de la hoja. */
  base: 'number' | 'string' | 'boolean' | 'opaque';
  /** true si es una lista de valores simples (number[]). */
  list?: boolean;
  optional: boolean;
}

type Decl = ts.InterfaceDeclaration | ts.TypeAliasDeclaration;

export function loadTypes(file = TYPES_FILE): { sf: ts.SourceFile; decls: Map<string, Decl> } {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true);
  const decls = new Map<string, Decl>();
  sf.forEachChild((n) => {
    if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) decls.set(n.name.text, n);
  });
  return { sf, decls };
}

const propName = (n: ts.PropertyName): string => (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n) ? n.text : n.getText());

const literalOf = (t: ts.TypeNode): string | number | boolean | undefined => {
  if (!ts.isLiteralTypeNode(t)) return undefined;
  const l = t.literal;
  if (ts.isStringLiteral(l)) return l.text;
  if (ts.isNumericLiteral(l)) return Number(l.text);
  if (l.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (l.kind === ts.SyntaxKind.FalseKeyword) return false;
  return undefined;
};

const isNullish = (t: ts.TypeNode): boolean =>
  t.kind === ts.SyntaxKind.UndefinedKeyword || (ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword);

/**
 * Grupos que el registro modela como UNA sola entrada `object` en vez de una por hoja: sus claves empiezan por un número
 * (`125Hz`, `250Hz`…), que `parsePath` del validador no admite y que la forma de ruta del Worker rechaza.
 */
export const OPAQUE_ROOTS: ReadonlySet<string> = new Set(['roomDimensions.fieldRT60Bands']);

/** Enumera las hojas de una interfaz de types.ts. Los `OPAQUE_ROOTS` se tratan como una sola hoja sin recorrerlos. */
export function enumerateLeaves(rootName = 'AppState', file = TYPES_FILE): Leaf[] {
  const { decls } = loadTypes(file);
  const leaves: Leaf[] = [];

  const visitType = (t: ts.TypeNode, path: string, optional: boolean): void => {
    if (OPAQUE_ROOTS.has(path)) { leaves.push({ path, base: 'opaque', optional }); return; }
    if (ts.isParenthesizedTypeNode(t)) return visitType(t.type, path, optional);
    switch (t.kind) {
      case ts.SyntaxKind.NumberKeyword: leaves.push({ path, base: 'number', optional }); return;
      case ts.SyntaxKind.StringKeyword: leaves.push({ path, base: 'string', optional }); return;
      case ts.SyntaxKind.BooleanKeyword: leaves.push({ path, base: 'boolean', optional }); return;
      default: break;
    }
    if (ts.isLiteralTypeNode(t)) {
      const lit = literalOf(t);
      leaves.push({ path, base: typeof lit === 'number' ? 'number' : typeof lit === 'boolean' ? 'boolean' : 'string', literals: lit === undefined ? [] : [lit], optional });
      return;
    }
    if (ts.isUnionTypeNode(t)) {
      const members = t.types.filter((m) => !isNullish(m));
      const nullable = members.length !== t.types.length;
      if (members.every((m) => literalOf(m) !== undefined)) {
        const lits = members.map((m) => literalOf(m)!);
        leaves.push({ path, base: typeof lits[0] === 'number' ? 'number' : typeof lits[0] === 'boolean' ? 'boolean' : 'string', literals: lits, optional: optional || nullable });
        return;
      }
      if (members.length === 1) return visitType(members[0], path, optional || nullable);
      leaves.push({ path, base: 'opaque', optional: optional || nullable });
      return;
    }
    if (ts.isArrayTypeNode(t)) {
      const el = t.elementType;
      if (el.kind === ts.SyntaxKind.NumberKeyword) { leaves.push({ path, base: 'number', list: true, optional }); return; }
      if (ts.isTypeReferenceNode(el) && decls.has(el.typeName.getText()) && ts.isInterfaceDeclaration(decls.get(el.typeName.getText())!)) {
        visitMembers((decls.get(el.typeName.getText()) as ts.InterfaceDeclaration).members, `${path}[]`);
        return;
      }
      leaves.push({ path, base: 'opaque', list: true, optional });
      return;
    }
    if (ts.isTypeLiteralNode(t)) return visitMembers(t.members, path);
    if (ts.isTypeReferenceNode(t)) {
      const name = t.typeName.getText();
      const d = decls.get(name);
      if (d && ts.isInterfaceDeclaration(d)) return visitMembers(d.members, path);
      if (d && ts.isTypeAliasDeclaration(d)) return visitType(d.type, path, optional);
      leaves.push({ path, base: 'opaque', optional });
      return;
    }
    leaves.push({ path, base: 'opaque', optional });
  };

  const visitMembers = (members: ts.NodeArray<ts.TypeElement>, prefix: string): void => {
    for (const m of members) {
      if (!ts.isPropertySignature(m) || !m.type) continue;
      const name = propName(m.name);
      visitType(m.type, prefix ? `${prefix}.${name}` : name, !!m.questionToken);
    }
  };

  const root = decls.get(rootName);
  if (!root || !ts.isInterfaceDeclaration(root)) throw new Error(`No existe la interfaz ${rootName} en ${file}`);
  visitMembers(root.members, '');
  return leaves;
}

/**
 * ¿Existe la ruta (con '[]' para listas) dentro de una interfaz de types.ts? Admite tipos `any` (acepta cualquier
 * continuación), tipos importados con import('…') y uniones con null.
 */
export function pathExists(rootName: string, path: string, file = TYPES_FILE): boolean {
  const { decls } = loadTypes(file);
  const tokens = path.split('.').map((t) => ({ name: t.replace(/\[\]$/, ''), arr: t.endsWith('[]') }));

  const members = (t: ts.TypeNode): ts.NodeArray<ts.TypeElement> | 'any' | null => {
    if (ts.isParenthesizedTypeNode(t)) return members(t.type);
    if (t.kind === ts.SyntaxKind.AnyKeyword || ts.isImportTypeNode(t)) return 'any';
    if (ts.isUnionTypeNode(t)) {
      for (const m of t.types) if (!isNullish(m)) { const r = members(m); if (r) return r; }
      return null;
    }
    if (ts.isArrayTypeNode(t)) return members(t.elementType);
    if (ts.isTypeLiteralNode(t)) return t.members;
    if (ts.isTypeReferenceNode(t)) {
      const d = decls.get(t.typeName.getText());
      if (d && ts.isInterfaceDeclaration(d)) return d.members;
      if (d && ts.isTypeAliasDeclaration(d)) return members(d.type);
      return 'any';
    }
    return null;
  };

  const rootDecl = decls.get(rootName);
  if (!rootDecl || !ts.isInterfaceDeclaration(rootDecl)) return false;
  let current: ts.NodeArray<ts.TypeElement> | 'any' | null = rootDecl.members;
  for (let i = 0; i < tokens.length; i++) {
    if (current === 'any') return true;
    if (!current) return false;
    const prop = current.find((m): m is ts.PropertySignature => ts.isPropertySignature(m) && propName(m.name) === tokens[i].name);
    if (!prop || !prop.type) return false;
    if (i === tokens.length - 1) return true;
    current = members(prop.type);
  }
  return true;
}
