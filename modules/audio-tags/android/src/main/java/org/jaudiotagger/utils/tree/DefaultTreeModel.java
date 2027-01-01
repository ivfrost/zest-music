/*
 * Written for Zest Music on 1 January 2027. Replaces the jaudiotagger 3.0.1 class of the
 * same name, which the build leaves out. Only what jaudiotagger calls is here.
 *
 * SPDX-License-Identifier: LGPL-2.1-or-later
 */
package org.jaudiotagger.utils.tree;

/** Holds the root of the atom tree. */
public class DefaultTreeModel {
  private final TreeNode root;

  public DefaultTreeModel(TreeNode root) {
    this.root = root;
  }
}
