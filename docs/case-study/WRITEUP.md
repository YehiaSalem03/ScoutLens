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

## Added later

Two things were added at the author's request after every result above was known: a second measure and a combined shortlist. Neither changes the answer. The answer is still no, decided by VAEP alone, on the same picks. The rules of both are under "Changes" in [PROTOCOL.md](PROTOCOL.md), written before the final run.

This test used ScoutLens's original ratings. We have since changed how centre-backs and midfielders are rated.

### With danger stopped

VAEP barely sees defending, so we later added a second measure that credits danger stopped. On that one, ScoutLens had 11 hits and goals plus assists had 9.

It is VAEP plus the danger a player stopped by winning the ball or blocking the attack, less the danger that got past a player who was dribbled past, per 90 minutes after New Year. The picks, the peers and the hit line are the same as in the main test.

| Method | Hits out of 25 | Hit rate | 95% interval | Random does as well |
|---|---|---|---|---|
| ScoutLens | 11 | 44% | 23% to 64% | 4.4% |
| Goals plus assists | 9 | 36% | 19% to 52% | 20.5% |
| Most minutes | 8 | 32% | 19% to 47% | 35.5% |
| Random | 6.8 on average | 27% | 12% to 44% | |

ScoutLens minus goals plus assists is 8 points, with an interval from -15 to +32.

Every sensitivity check, in hits:

| Check | ScoutLens | Goals plus assists | Most minutes | Random |
|---|---|---|---|---|
| Main test, 25 picks | 11 | 9 | 8 | 6.8 |
| Only players with 900+ minutes | 11 | 8 | 8 | 7.7 |
| Top 3 per position, 15 picks | 7 | 5 | 5 | 4.1 |
| Stricter hit line, 75th percentile | 8 | 5 | 7 | 5.3 |
| Looser hit line, 50th percentile | 12 | 13 | 13 | 10.5 |
| Leaving out those who barely played | 11 of 22 | 9 of 25 | 8 of 25 | 7.1 of 22 |

What to hold against it:

- It was added after the results were known, and we had seen what it gave.
- The lead is two hits, which could be luck.
- It favours defenders in weaker teams, who have more danger to stop.
- Counting loose balls, and weighing both parts equally, are our judgement. In a trial without loose balls, ScoutLens had 11 hits and goals plus assists had 10.

For the three players, the second half on this measure was percentile 68.5 for Mahrez, over the hit line, 51.5 for Vardy, under it, and 68.9 for Kanté, over it. The picks do not change, so Kanté is still not on the ScoutLens shortlist.

### Combined shortlist

Taking turns between ScoutLens and goals plus assists gives 25 names. 15 had a strong second half, including Mahrez and Vardy. Random picks average about 7, and do as well as 15 about 3 times in 10,000. The list does not have Kanté.

In each position it takes ScoutLens's 1st pick, then the 1st pick of goals plus assists, then each one's 2nd, and so on until there are five, skipping a name already on it. It is not a baseline.

| Method | Hits out of 25 | Hit rate | 95% interval |
|---|---|---|---|
| Combined shortlist | 15 | 60% | 40% to 78% |
| ScoutLens | 13 | 52% | 29% to 73% |
| Goals plus assists | 13 | 52% | 30% to 75% |

Every sensitivity check. Each cell shows hits by the main measure, then without shots, then with danger stopped.

| Check | Combined shortlist | ScoutLens | Goals plus assists |
|---|---|---|---|
| Main test, 25 picks | 15 / 13 / 11 | 13 / 10 / 11 | 13 / 15 / 9 |
| Only players with 900+ minutes | 13 / 14 / 9 | 12 / 12 / 11 | 14 / 14 / 8 |
| Top 3 per position, 15 picks | 11 / 9 / 7 | 9 / 6 / 7 | 9 / 10 / 5 |
| Stricter hit line, 75th percentile | 15 / 11 / 7 | 13 / 9 / 8 | 12 / 12 / 5 |
| Looser hit line, 50th percentile | 17 / 19 / 13 | 15 / 17 / 12 | 17 / 16 / 13 |
| Leaving out those who barely played | 15 / 13 / 11 of 23 | 13 / 10 / 11 of 22 | 13 / 15 / 9 of 25 |

What to hold against it:

- It was added after the results were known. ScoutLens alone had 13.
- We tried other ways to combine them. Averaging the two scores gave about 11, and taking turns the other way round gave 16. ScoutLens goes first because it is the tool being tested, not because of the score.
- Two more hits than either list alone could be luck. In tests on first-half matches only, taking turns averaged 12.9 hits against 12.6 for ScoutLens alone.
- Without the value of shots, goals plus assists did better on its own: 15 against 13.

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
