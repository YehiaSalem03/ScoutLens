# Would ScoutLens have found them?

**No.** On 1 January 2016 the ScoutLens shortlist did no better than counting goals and assists. Each method named 25 outfield players, and each had 13 who went on to a strong second half. The shortlist had Riyad Mahrez, but **missed N'Golo Kanté and Jamie Vardy**. Goals plus assists had both Mahrez and Vardy.

ScoutLens did beat picking at random. That was not the test it had to pass.

## The question

Leicester won the 2015/16 Premier League with Kanté, Mahrez and Vardy. That summer [Kanté moved to Chelsea](https://www.skysports.com/football/news/11668/10503502/ngolo-kante-seals-32m-transfer-from-leicester-to-chelsea-sky-sources), and [Vardy signed a new contract](https://www.si.com/soccer/2016/06/23/jamie-vardy-leicester-city-sign-contract-extension) after talk of a move to Arsenal. Two years later [Mahrez joined Manchester City](https://global.espn.com/football/story/_/id/37558039/manchester-city-sign-riyad-mahrez-leicester-city-club-record-deal) for a club record fee.

Finding them afterwards is easy. The fair question is what the tool would have said at the halfway point.

## How the test worked

**Freeze the data.** ScoutLens was rebuilt from the 190 matches played before 1 January 2016, and every model was fitted again on those matches alone. To check that nothing leaked in, all 190 later matches were deliberately corrupted and the build was run again. The result was identical.

**Pick.** The app already has a rule for suggesting players: average a player's percentiles on the key metrics for their position. It named the top five centre-backs, full-backs, midfielders, attacking midfielders and wingers, and strikers with at least 450 minutes.

**Score.** A pick is a hit if the player ranked in roughly the top third of their position after New Year (67th percentile or higher). The measure is VAEP per 90, which values each action by how it changes the chance of scoring and conceding. ScoutLens does not pick on it. A pick who played under 450 minutes counts as a miss.

**Compare.** To pass, the shortlist had to beat random picks clearly, and have more hits than both goals plus assists and most minutes played.

The rules were written down before any result was seen, and the pass mark has not moved.

## The result

| Method | Hits out of 25 | Hit rate | 95% interval |
|---|---|---|---|
| **ScoutLens** | **13** | **52%** | 29% to 73% |
| Goals plus assists | 13 | 52% | 30% to 75% |
| Most minutes | 7 | 28% | 14% to 45% |
| Random | 6.8 on average | 27% | 12% to 44% |

- **Against random:** a random list does this well 0.5% of the time.
- **Against goals plus assists:** level. The difference is 0 points, with an interval from -26 to +25. That is too wide to say the two are equally good, only that ScoutLens showed no advantage.
- **Against most minutes:** 24 points ahead, but the interval runs from -1 to +48. Ahead, not proven.

A second view leaves out the value of shots, because it is steadier from match to match. ScoutLens does worse there: 10 hits, against 15 for goals plus assists.

One result is kinder. Across all 244 outfield players who kept playing, a higher ScoutLens score went with a better second half, though weakly (correlation 0.26, interval 0.13 to 0.38). The ranking carries some signal. That does not change the answer.

## The three players

**Mahrez: found, and it held up.** Ranked first of 75 attacking midfielders and wingers, then finished at the 75th percentile after New Year. But goals plus assists ranked Mahrez first too, so ScoutLens added nothing here.

**Vardy: missed.** This is the tool's failure. Vardy ranked 8th of 39 strikers, at the 86th percentile for goals but the 42nd for expected assists, and an average of five metrics marks that down. The second half was a hit, at the 75th percentile. Both simple methods had Vardy on their lists.

**Kanté: not found.** Kanté ranked 13th of 64 midfielders. ScoutLens saw the ball-winning: 98th percentile for interceptions and 95th for tackles won. Three of the five midfield metrics are about using the ball, and Kanté was 24th percentile for progressive passes. By the measure used here the second half was no hit either, at the 37th percentile, so the test does not contradict the ranking. But that measure cannot see work off the ball, so it is weak evidence either way.

## Where else it was wrong

**Strikers were the worst group.** Only Sergio Agüero was a hit. Romelu Lukaku, the top pick, fell to the 4th percentile. Christian Benteke, Olivier Giroud and Odion Ighalo missed too. Harry Kane had a strong second half and was not on the list.

**The other hits:** Mamadou Sakho, Laurent Koscielny and Virgil van Dijk at centre-back; Alberto Moreno, Robert Brady and Christian Fuchs at full-back; Harry Arter and Lucas Leiva in midfield; Alexis Sánchez, Dimitri Payet and Sadio Mané with Mahrez in attack.

**The other misses:** Federico Fernández, John Stones, Fernandinho, Yann M'Vila and Gerard Deulofeu. Jordan Amavi, Ashley Young and Santi Cazorla barely played after New Year.

## Would different settings have changed it?

These are sensitivity checks, fixed in advance. None can change the answer. Each cell shows hits by the main measure, then by the view without shots.

| Check | ScoutLens | Goals plus assists | Most minutes | Random |
|---|---|---|---|---|
| Main test, 25 picks | 13 / 10 | 13 / 15 | 7 / 8 | 6.8 |
| Only players with 900+ minutes | 12 / 12 | 14 / 14 | 6 / 8 | 7.7 |
| Top 3 per position, 15 picks | 9 / 6 | 9 / 10 | 4 / 6 | 4.1 |
| Stricter hit line, 75th percentile | 13 / 9 | 12 / 12 | 4 / 6 | 5.3 |
| Looser hit line, 50th percentile | 15 / 17 | 17 / 16 | 14 / 15 | 10.5 |
| Leaving out those who barely played | 13 / 10 of 22 | 13 / 15 of 25 | 7 / 8 of 25 | 7.1 of 22 |

ScoutLens is ahead of goals plus assists in 3 of the 12 comparisons, level in 2 and behind in 7. No lead is clear of its interval. One deficit is: top 3 picks without shots.

## What this does not prove

- **Not that the tool is useless, or that it works.** This is one league, one season and 25 picks. Only a large effect could show.
- **Not that goals and assists are enough.** They tied on this measure, which itself rewards goals.
- **Not that anyone was "discovered".** The rule knows nothing about price or fame. Agüero and Sánchez count like unknowns.
- **Not a clean blind test.** The rules were written by people who knew how the season ended, and the app's metrics were chosen while looking at the full season.
- **Not a verdict on defenders or ball-winners.** VAEP cannot see positioning or work off the ball, and it is noisy over half a season.

What I take from it: a plain average rewards all-rounders. One or two ordinary numbers were enough to push Vardy and Kanté off the list. That is a reason to look at the profile behind a score, not to change the rule now and claim a win.

*Data: StatsBomb Open Data, Premier League 2015/16. The full rules are in [PROTOCOL.md](PROTOCOL.md), and [RUN.md](RUN.md) shows how to repeat the test.*

## Short version for LinkedIn

I built a football scouting tool, then tested whether it would have found Leicester's stars halfway through 2015/16.

It would not have.

I rebuilt it using only matches before 1 January 2016, fixed the rules before seeing any result, and let it name 25 players. Then I checked who had a strong second half.

→ ScoutLens: 13 of 25
→ Goals plus assists: 13 of 25
→ Most minutes: 7 of 25
→ Random: about 7 of 25

It found Mahrez, but so did counting goals and assists. It missed Vardy, who was on that simple list. It ranked Kanté 13th among midfielders: elite at winning the ball, marked down for passing.

The lesson for me: averaging metrics rewards all-rounders, and a couple of ordinary numbers can hide a standout. And a tool needs to beat the simple method, not just random picks.

One season and 25 picks cannot settle much. But I would rather publish the test it failed than a demo it could not lose.

Data: StatsBomb Open Data.
