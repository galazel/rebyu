"""Standard BKT (no forgetting) fitted by EM / Baum-Welch, with random restarts.

pyBKT 1.4's EM breaks on NumPy 2 (`log_likelihoods[i][0] = array`), so this is
the same model written out. State 1 = known.
"""
import numpy as np

BOUND = (0.001, 0.499)  # guess/slip < 0.5 keeps the two states identifiable


def _seqs(df):
    return [g.correct.to_numpy(int) for _, g in df.groupby(["learner_id", "skill_key"], sort=False)]


def _estep(seqs, L0, T, G, S):
    n_L0 = n_T_num = n_T_den = n_G_num = n_G_den = n_S_num = n_S_den = 0.0
    ll = 0.0
    for y in seqs:
        n = len(y)
        e1 = np.where(y == 1, 1 - S, S)          # P(obs | known)
        e0 = np.where(y == 1, G, 1 - G)          # P(obs | unknown)
        a = np.zeros((n, 2)); c = np.zeros(n)
        a[0] = [(1 - L0) * e0[0], L0 * e1[0]]
        c[0] = a[0].sum(); a[0] /= c[0]
        for t in range(1, n):
            pk = a[t - 1, 1] + a[t - 1, 0] * T
            a[t] = [(1 - pk) * e0[t], pk * e1[t]]
            c[t] = a[t].sum(); a[t] /= c[t]
        ll += np.log(c).sum()
        b = np.ones((n, 2))
        for t in range(n - 2, -1, -1):
            # transition: from 0 -> 0 (1-T), 0 -> 1 (T); from 1 -> 1
            nxt = np.array([e0[t + 1] * b[t + 1, 0], e1[t + 1] * b[t + 1, 1]])
            b[t] = [(1 - T) * nxt[0] + T * nxt[1], nxt[1]]
            b[t] /= c[t + 1]
        g = a * b
        g /= g.sum(1, keepdims=True)
        n_L0 += g[0, 1]
        for t in range(n - 1):
            # xi(0->1)
            xi01 = a[t, 0] * T * e1[t + 1] * b[t + 1, 1] / c[t + 1]
            n_T_num += xi01
            n_T_den += g[t, 0]
        n_G_num += (g[:, 0] * (y == 1)).sum(); n_G_den += g[:, 0].sum()
        n_S_num += (g[:, 1] * (y == 0)).sum(); n_S_den += g[:, 1].sum()
    return ll, (n_L0 / len(seqs), n_T_num / max(n_T_den, 1e-12),
                n_G_num / max(n_G_den, 1e-12), n_S_num / max(n_S_den, 1e-12))


def fit(df, restarts=5, iters=100, seed=42):
    seqs = _seqs(df)
    rng = np.random.default_rng(seed)
    best = None
    for r in range(restarts):
        p = (0.3, 0.1, 0.2, 0.1) if r == 0 else (rng.uniform(.05, .9), rng.uniform(.01, .4),
                                                 rng.uniform(.05, .45), rng.uniform(.01, .45))
        prev = -np.inf
        for _ in range(iters):
            ll, q = _estep(seqs, *p)
            L0, T, G, S = q
            p = (float(np.clip(L0, .001, .999)), float(np.clip(T, .0001, .999)),
                 float(np.clip(G, *BOUND)), float(np.clip(S, *BOUND)))
            if ll - prev < 1e-5:
                break
            prev = ll
        if best is None or ll > best[0]:
            best = (ll, p)
    ll, (L0, T, G, S) = best
    return {"prior": L0, "learn": T, "guess": G, "slip": S, "loglik": ll, "sequences": len(seqs), "rows": int(len(df))}


def predict(df, params):
    """P(correct) before each row, forward pass per (learner, skill_key) in row order.
    `params` is a dict or a callable skill_key -> dict."""
    out = np.empty(len(df))
    pos = {ix: i for i, ix in enumerate(df.index)}
    for key, g in df.groupby(["learner_id", "skill_key"], sort=False):
        pr = params(key[1]) if callable(params) else params
        L0, T, G, S = pr["prior"], pr["learn"], pr["guess"], pr["slip"]
        pk = L0
        for ix, y in zip(g.index, g.correct.to_numpy(int)):
            out[pos[ix]] = pk * (1 - S) + (1 - pk) * G
            post = pk * (1 - S) / (pk * (1 - S) + (1 - pk) * G) if y else pk * S / (pk * S + (1 - pk) * (1 - G))
            pk = post + (1 - post) * T
    return out
