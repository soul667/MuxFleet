// Build a folder/file tree from a flat list of document paths.

export interface DocTreeNode {
  type: "folder" | "file";
  name: string;
  path?: string;
  children?: DocTreeNode[];
}

export function buildDocTree(docs: { path: string; title: string }[]): DocTreeNode[] {
  const root: DocTreeNode[] = [];
  for (const doc of docs) {
    const parts = doc.path.split("/");
    let level = root;
    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1;
      let node = level.find((item) => item.name === part);
      if (!node) {
        node = isFile
          ? { type: "file", name: part, path: doc.path }
          : { type: "folder", name: part, children: [] };
        level.push(node);
      }
      if (!isFile) level = node.children!;
    });
  }
  return root;
}

export function flattenTree(nodes: DocTreeNode[]): string[] {
  const paths: string[] = [];
  for (const node of nodes) {
    if (node.type === "file" && node.path) paths.push(node.path);
    if (node.children) paths.push(...flattenTree(node.children));
  }
  return paths;
}
