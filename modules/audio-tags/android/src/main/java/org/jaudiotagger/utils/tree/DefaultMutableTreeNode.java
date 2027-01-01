/*
 * Written for Zest Music on 1 January 2027. Replaces the jaudiotagger 3.0.1 class of the
 * same name, which the build leaves out. Only what jaudiotagger calls is here.
 *
 * SPDX-License-Identifier: LGPL-2.1-or-later
 */
package org.jaudiotagger.utils.tree;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.Enumeration;
import java.util.List;

/** An MP4 atom with its child atoms, in file order. */
public class DefaultMutableTreeNode implements MutableTreeNode {
  private final Object userObject;
  private final List<DefaultMutableTreeNode> children = new ArrayList<>();
  private DefaultMutableTreeNode parent;

  public DefaultMutableTreeNode() {
    this(null);
  }

  public DefaultMutableTreeNode(Object userObject) {
    this.userObject = userObject;
  }

  /** Appends a node that has no parent yet. */
  public void add(MutableTreeNode node) {
    DefaultMutableTreeNode child = (DefaultMutableTreeNode) node;
    child.parent = this;
    children.add(child);
  }

  public Object getUserObject() {
    return userObject;
  }

  public TreeNode getParent() {
    return parent;
  }

  public boolean isRoot() {
    return parent == null;
  }

  /** The distance from the root. */
  public int getLevel() {
    int level = 0;
    for (DefaultMutableTreeNode node = parent; node != null; node = node.parent) {
      level++;
    }
    return level;
  }

  public DefaultMutableTreeNode getPreviousSibling() {
    if (parent == null) return null;
    int index = parent.children.indexOf(this);
    return index > 0 ? parent.children.get(index - 1) : null;
  }

  /** This node, then each child's subtree in order. */
  public Enumeration<DefaultMutableTreeNode> preorderEnumeration() {
    List<DefaultMutableTreeNode> order = new ArrayList<>();
    Deque<DefaultMutableTreeNode> pending = new ArrayDeque<>();
    pending.push(this);
    while (!pending.isEmpty()) {
      DefaultMutableTreeNode node = pending.pop();
      order.add(node);
      for (int i = node.children.size() - 1; i >= 0; i--) {
        pending.push(node.children.get(i));
      }
    }
    return Collections.enumeration(order);
  }

  @Override
  public String toString() {
    return String.valueOf(userObject);
  }
}
