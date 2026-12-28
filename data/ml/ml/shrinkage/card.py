"""The shrinkage model card and its gain-by-metric figure, from reports/shrinkage/metrics.json."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ml.common.cards import render_model_card

FAMILY_LABEL = {"gamma": "Gamma-Poisson", "beta": "Beta-binomial", "normal": "Normal-Normal"}


def _pct(x: float | None) -> str:
    return "n/a" if x is None else f"{100 * x:+.1f}%"


def _ranked_cells(row: dict[str, Any]) -> list[Any]:
    """Blank for a report written before the ranked-positions score, or a build without percentiles."""
    if row.get("ranked_n_players") is None:
        return ["n/a", "n/a", "n/a"]
    return [
        row["ranked_n_players"],
        f"{_pct(row['ranked_gain'])} [{_pct(row['ranked_gain_lo'])}, {_pct(row['ranked_gain_hi'])}]",
        f"{100 * row['ranked_coverage']:.0f}%",
    ]


def plot_gains(result: dict[str, Any], path: Path) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    rows = sorted(result["rows"], key=lambda r: r["gain"])
    fig, ax = plt.subplots(figsize=(7, 0.26 * len(rows) + 1.2))
    y = range(len(rows))
    gain = [100 * r["gain"] for r in rows]
    err = [[100 * (r["gain"] - r["gain_lo"]) for r in rows], [100 * (r["gain_hi"] - r["gain"]) for r in rows]]
    ax.barh(list(y), gain, xerr=err, color="#2f5fd0", ecolor="#555", error_kw={"lw": 0.8})
    ax.set_yticks(list(y), [r["metric_id"] for r in rows], fontsize=7)
    ax.axvline(0, color="#222", lw=0.8)
    ax.set_xlabel("Out-of-sample error removed by shrinking, % (95% CI over players)")
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)


def build_card(summary: dict[str, Any]) -> str:
    ev = summary["evaluation"]
    macro = ev["macro_gain"]
    rows = sorted(ev["rows"], key=lambda r: -r["gain"])
    sl = ev.get("squad_lab")
    improved = f"{ev['metrics_improved']} of {ev['metrics_total']}"
    tables: list[dict[str, Any]] = [
        {
            "heading": "Out-of-sample error, shrunk against raw (fit on odd matches, test on even)",
            "note": (
                "Each player's matches are numbered by date; odd ones fit the prior and the player's estimate, even ones are the "
                "test. Error is the exposure-weighted squared error of the even-half rate. 'Removed' is 1 minus shrunk/raw error, "
                "so positive means shrinking helped; the interval resamples players (1000 draws). "
                f"Players need {ev['min_half_minutes']:.0f} minutes in each half. The last three columns score only the position "
                "groups the metric is ranked for, so groups that are never shown it do not flatter the result."
            ),
            "header": [
                "Metric",
                "Model",
                "Players",
                "Error removed [95% CI]",
                "Players under 900 min",
                "80% predictive coverage",
                "Ranked positions: players",
                "Ranked: error removed [95% CI]",
                "Ranked: 80% coverage",
            ],
            "rows": [
                [
                    r["metric_id"],
                    FAMILY_LABEL[r["family"]],
                    r["n_players"],
                    f"{_pct(r['gain'])} [{_pct(r['gain_lo'])}, {_pct(r['gain_hi'])}]",
                    _pct(r["gain_short"]),
                    f"{100 * r['coverage']:.0f}%",
                    *_ranked_cells(r),
                ]
                for r in rows
            ],
        }
    ]
    if sl:
        tables.append(
            {
                "heading": f"Squad lab range, checked on the odd/even split ({sl['n_players']} outfield players)",
                "note": (
                    f"Contribution = {' + '.join(sl['components'])} per 90. Each interval is built from the odd matches and scored "
                    "against the contribution actually realised in the even matches."
                ),
                "header": [
                    "Interval",
                    "Stated level",
                    "Share of even-half values inside",
                    "Median half-width (per 90)",
                ],
                "rows": [
                    [
                        "Old: raw rate, plus or minus |h1 - h2| / 2",
                        "about 68%",
                        f"{100 * sl['split_half_coverage']:.0f}%",
                        f"{sl['split_half_median_halfwidth']:.2f}",
                    ],
                    [
                        "Posterior of the rate itself (not shown in the Squad lab)",
                        f"{100 * sl['level']:.0f}%",
                        f"{100 * sl['posterior_rate_coverage']:.0f}%",
                        f"{sl['posterior_rate_median_halfwidth']:.2f}",
                    ],
                    [
                        "New: posterior predictive, with the even half's own sampling noise (what the panel shows)",
                        f"{100 * sl['level']:.0f}%",
                        f"{100 * sl['predictive_coverage']:.0f}%",
                        f"{sl['predictive_median_halfwidth']:.2f}",
                    ],
                ],
            }
        )
    card = {
        "title": "Empirical-Bayes shrinkage of player metrics, v1",
        "summary": (
            f"Shrinks per-90 and rate metrics towards their position-group prior, so a player with few minutes gets an honest "
            f"estimate and interval instead of a hidden row. Out of sample it removes {_pct(macro['estimate'])} of squared error "
            f"on average (95% CI {_pct(macro['lo'])} to {_pct(macro['hi'])}); it helped {improved} metrics."
        ),
        "details": [
            f"Shipped model id: `{summary['model_id']}` (exports/shrinkage/priors.json, applied by the pipeline; `data:build` needs no Python).",
            "Counts and per-90 sums (including xG and xT totals): Gamma-Poisson. Fitted by marginal likelihood per metric and position group, with a Pearson dispersion that widens the interval for match-to-match clustering.",
            "Rates (pass completion, tackle, dribble, aerial and cross success, and the share of pressures that are counterpresses): beta-binomial with a design-effect correction on the attempts.",
            "Signed metrics (xT added, goals prevented, shot placement): Normal-Normal, with each player's sampling variance taken from their own match-level spread.",
            f"Priors use players with at least {summary['fit_min_minutes']} minutes. Published intervals are 80% central posterior intervals.",
            "Left without an interval: VAEP per 90 and its parts (a sum of signed values rather than a count, so it needs its own family and check); "
            "possession share (it describes the matches played, not a skill, and its attempts are minutes rather than separate tries); and aerials lost, "
            "possession-adjusted interceptions and crosses (on the positions they are ranked for, the odd/even check did not show that shrinking "
            "beats the raw rate). The averages on this card cover only the metrics that ship, so those three are not in them. "
            "configs/shrinkage.yaml holds the list and the measured figures.",
            "Left without an interval in some positions: cross accuracy for full-backs, goal-creating actions for strikers, and assists for both. All three "
            "metrics passed the odd/even check, and these positions were removed after seeing the results: the fit found little spread between players there, so "
            "everyone got a similar narrow range and most players' own published figure fell outside it. Assists for strikers is the mildest case. The scores here leave those positions out.",
        ],
        "intended_use": [
            "Show players between 300 and 900 minutes with an interval instead of hiding them, and draw that interval on the percentile bars.",
            "Give the Squad lab a range that comes from the data's own uncertainty.",
            "Not a prediction of next season: it estimates the rate this season's matches support, shrunk towards the position group.",
        ],
        "data": [
            f"StatsBomb Open Data, Premier League 2015/16 only (scope `{summary['scope']}`): {summary['n_players']} players, {summary['n_player_matches']} player-matches.",
            "Per-match counts come from the pipeline's own tables. Only fitted priors and aggregate scores are committed, never a player row.",
        ],
        "tables": tables,
        "figures": [("Error removed by shrinking, per metric", "gain_by_metric.png")],
        "limitations": [
            "One season, one league: priors are fitted on the very players they are then applied to (standard empirical Bayes). The odd/even test is what checks that this helps, not the fit.",
            "Odd and even matches are interleaved in time, so form and fitness are shared between the halves. This test says nothing about next season.",
            "Dispersion is one number per metric and group; a player whose matches are unusually uneven gets an interval that is a little too narrow.",
            "Discrete count intervals over-cover slightly (a value on the edge counts as inside); the coverage column is therefore an upper bound.",
            "Where the fitted spread between players is close to zero, everyone gets nearly the same narrow range, and the odd/even test cannot see it because the held-out half's own noise is far larger. Check each position's spread before trusting a new prior.",
            "Position groups are the pipeline's season mode, so a player who changed role is shrunk towards one group.",
        ],
        "licence": [
            "Derived from StatsBomb Open Data under its user agreement. The priors are aggregate numbers; no event or player-level table is committed.",
        ],
    }
    return render_model_card(card)
