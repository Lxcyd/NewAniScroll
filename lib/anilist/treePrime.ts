/**
 * Arbres de relations reçus d'avance (le paquet de fiches,
 * /api/v2/fiche-bundle), pour RelationsGraph : un module minuscule à part, pour
 * que la pop-up puisse le remplir sans embarquer le graphe (chargé en
 * `dynamic`). Le graphe le lit avant de demander /api/v2/relations/tree.
 */
const primed = new Map<number, { nodes: any[]; edges: any[] }>();

export function primeTree(id: number, tree: { nodes?: any[]; edges?: any[] } | null | undefined): void {
  if (!tree?.nodes?.length) return;
  primed.set(id, { nodes: tree.nodes, edges: tree.edges || [] });
}

export function takePrimedTree(id: number): { nodes: any[]; edges: any[] } | undefined {
  return primed.get(id);
}
