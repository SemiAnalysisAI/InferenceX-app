'use client';

let installed = false;

// Browser page translation moves React's text nodes, so React later removes or inserts beside a
// node that is no longer a child. https://github.com/facebook/react/issues/11538
export function installTranslationDomGuard(): void {
  if (typeof Node === 'undefined' || installed) return;
  installed = true;

  const { removeChild, insertBefore } = Node.prototype;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child) as T;
  };
  Node.prototype.insertBefore = function <T extends Node>(
    this: Node,
    node: T,
    reference: Node | null,
  ): T {
    if (reference && reference.parentNode !== this) return node;
    return insertBefore.call(this, node, reference) as T;
  };
}
