"""Snap station pairs to a plausible BDOT10k track. This is a visual approximation."""

import math
import zipfile
from functools import lru_cache

import numpy as np
from city import geo, objects, src, tag
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from ztm import direct


@lru_cache(None)
def graph(mode):
    lookup = {}
    edges = {}
    for f in sorted(src.glob("*GML.zip")):
        for p, pts, _ in objects(zipfile.ZipFile(f), "SKTR_L"):
            if tag(p, "rodzajPojazduSzynowego") != mode:
                continue
            prev = old = None
            for coord in pts:
                k = tuple(coord)
                i = lookup.setdefault(k, len(lookup))
                if prev is not None and prev != i:
                    edges[prev, i] = math.dist(old, coord)
                prev = i
                old = coord
    a = np.array(list(lookup))
    tree = cKDTree(a)
    for i, j in tree.query_pairs(28 if mode == "metro" else 6.5):
        edges.setdefault((i, j), math.dist(a[i], a[j]) + 7)
    return (
        tree,
        csr_matrix((list(edges.values()), tuple(zip(*edges))), shape=(len(a), len(a))),
        np.column_stack(geo.transform(*a.T)),
    )


@lru_cache(None)
def segment(mode, start, end):
    tree, graph_data, coords = graph(mode)
    a, b = [geo.transform(*q, direction="INVERSE") for q in (start, end)]
    (d1, d2), (i, j) = tree.query([a, b])
    if max(d1, d2) > 500 or i == j:
        return [start, end], True
    lengths, pred = dijkstra(
        graph_data, indices=i, directed=False, return_predecessors=True
    )
    if lengths[j] > math.dist(a, b) * 1.95 + 600:
        return [start, end], True
    path = [j]
    while path[-1] != i:
        path.append(pred[path[-1]])
    return coords[path[::-1]].tolist(), False


def trace(pts, mode):
    path = []
    idx = [0]
    gaps = 0
    for a, b in zip(pts, pts[1:]):
        points, miss = segment(
            "metro" if mode == "metro" else "kolej", tuple(a), tuple(b)
        )
        path.extend(points)
        idx.append(len(path) - 1)
        gaps += miss
    line, axis, _ = direct(path)
    return line, [axis[i] for i in idx], gaps
