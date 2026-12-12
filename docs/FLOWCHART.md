# SchedWiseAI Optimization Engine Flowcharts

These flowcharts describe the scheduling engine **as it is now built** (`engine.js`). They replace the earlier flowchart, which showed a Python engine using Google OR-Tools CP-SAT. That engine is no longer part of the system: the starting schedule is now built with a **greedy constraint-based method** and then improved by a **Genetic Algorithm (GA)**.

There are four charts:

1. [Full schedule generation](#1-full-schedule-generation-runga) — what happens when you press **Generate Schedule** or **Full Regenerate**.
2. [Fitness evaluation](#2-fitness-evaluation-fitness) — how one candidate schedule is scored. It is used inside charts 1 and 3.
3. [Incremental update](#3-incremental-update-repairschedule) — what happens when you press **Update affected classes**, also on an approved (locked) schedule.
4. [Giving classes to a teacher](#4-giving-classes-to-a-teacher-giveclasses) — which classes a new teacher takes over.

Each chart has a diagram (GitHub draws it from the Mermaid code) and a step table you can use to redraw it in your paper with standard flowchart symbols: **oval** = start/end, **rectangle** = process, **diamond** = decision, **parallelogram** = input/output.

---

## Terms

| Term | Meaning |
|---|---|
| Gene | One class: `{ teacher, room, time slot }` for one subject section. |
| Schedule (individual, chromosome) | A list of genes, one per subject section. |
| Population | A group of candidate schedules that the GA improves together. |
| Generation | One round of making a new population from the current one. |
| Hard rule | A rule that must not be broken (see chart 2, step F2). |
| Fitness | The score of a schedule. **Higher is better.** |

---

## 1. Full schedule generation (`runGA`)

```mermaid
flowchart TD
    A([Start: Generate Schedule]) --> B[/Input: faculty, rooms, subject sections,<br/>54 time slots Mon-Sat x 9 periods, 7:00 AM-8:30 PM, settings/]
    B --> C["Greedy seed: take the next section; give it to the qualified<br/>teacher with the most room under their maximum units,<br/>at the free time that spreads the week best<br/>(a fixed-time section only tries its fixed slot)"]
    C --> D{Found a time when the teacher, the section<br/>and a suitable room are free, and the teacher<br/>did not mark it unavailable?}
    D -- Yes --> D2[Place the section there]
    D -- No --> E[Give it a random gene;<br/>the GA will fix it later]
    D2 --> D3{More sections?}
    E --> D3
    D3 -- Yes --> C
    D3 -- No --> F[Initial population:<br/>the seed + 49 random schedules]
    F --> G[Score every schedule<br/>with the fitness function - chart 2]
    G --> H[Elitism: copy the best 10%<br/>into the next generation unchanged]
    H --> I[Tournament selection:<br/>pick 4 at random, keep the best;<br/>do it twice for two parents]
    I --> J[Single-point crossover:<br/>first part of parent 1 + rest of parent 2]
    J --> K["Mutation: each gene may be replaced by a random valid one<br/>(rate starts at 8% and falls to 1.6% by the last generation)"]
    K --> L[Score the child - chart 2]
    L --> M{Next generation full?<br/>50 schedules}
    M -- No --> I
    M -- Yes --> N[Record best and average score<br/>for the convergence chart]
    N --> O{Best score unchanged for 20 generations<br/>AND best schedule breaks no hard rule?}
    O -- Yes --> Q
    O -- No --> P{Reached 140 generations?}
    P -- No --> H
    P -- Yes --> Q[Take the best schedule found in any generation]
    Q --> R[Count rule violations;<br/>conflict-free if the total is 0]
    R --> S[/Output: schedule, fitness score, conflict report,<br/>convergence history; status Pending Review/]
    S --> T([End])
```

| Step | Symbol | What happens |
|---|---|---|
| 1 | Oval | **Start** (Generate Schedule or Full Regenerate). |
| 2 | Parallelogram | **Input**: faculty (specializations, maximum units, preferred days, unavailable times, teaching time), rooms (capacity), subject sections (specialization needed, online or laboratory, students, optional fixed day/period), 54 time slots (nine 1.5-hour periods a day, 7:00 AM to 8:30 PM), settings. |
| 3 | Rectangle | **Greedy seed**: take the next section and give it to the qualified teacher with the most room left under their maximum units (least loaded first; teachers it would take over their maximum come last). A fixed-time section only tries its fixed slot. |
| 4 | Diamond | Is there a time when the teacher is free, available and inside their teaching time, the section (its students) has no other class, and a suitable room is free? **Yes** → step 5. **No** → step 6. |
| 5 | Rectangle | Of those times, place the section at the one that spreads the week and the day best: a day the teacher prefers, then the day this section has the fewest classes on, then the day this teacher has the fewest classes on, then the period of the day (P1 7:00 AM to P9 7:00 PM) with the fewest classes so far, then the time with the fewest classes, then the earliest. Classes therefore use the whole day, evening included. |
| 6 | Rectangle | Give the section a random gene (a qualified teacher and a suitable room at a random time, or its fixed time). The GA fixes it later. |
| 7 | Diamond | More sections? **Yes** → step 3. **No** → step 8. |
| 8 | Rectangle | **Initial population**: the seed plus 49 random schedules (50 in all). |
| 9 | Rectangle | **Evaluate** each schedule with the fitness function (chart 2). |
| 10 | Rectangle | **Elitism**: the best 10% (5 schedules) go into the next generation unchanged, so the best answer is never lost. |
| 11 | Rectangle | **Selection**: tournament of 4, done twice, gives two parents. |
| 12 | Rectangle | **Crossover**: cut both parents at one random point and join them. |
| 13 | Rectangle | **Mutation**: each gene has a small chance of being replaced by a new random valid gene. The chance falls from 8% to 1.6% over the run (explore early, refine late). |
| 14 | Rectangle | **Evaluate** the child (chart 2). |
| 15 | Diamond | Is the next generation full (50)? **No** → step 11. **Yes** → step 16. |
| 16 | Rectangle | Record the generation's best and average score (shown as the convergence chart). |
| 17 | Diamond | **Early stop**: has the best score stayed the same for 20 generations *and* does the best schedule break no hard rule? (A subject that cannot be placed at all, see chart 2, does not count: no schedule can fix it.) **Yes** → step 19. **No** → step 18. |
| 18 | Diamond | Reached 140 generations? **No** → next generation (step 10). **Yes** → step 19. |
| 19 | Rectangle | Take the best schedule found in any generation. |
| 20 | Rectangle | Count the rule violations. The schedule is *conflict-free* if the total is 0. |
| 21 | Parallelogram | **Output**: the schedule, its fitness score, the conflict report and the convergence history. Its approval status is *Pending Review*. |
| 22 | Oval | **End**. |

---

## 2. Fitness evaluation (`fitness`)

```mermaid
flowchart TD
    A([Start: one candidate schedule]) --> B[F1. Count hard-rule violations]
    B --> C["F2. Hard penalty = violations x 1000"]
    C --> C2["F2b. Overload: hours given above teachers'<br/>maximums, x 300 (subtract)"]
    C2 --> D["F3. Workload balance: variance of teaching units<br/>between teachers, x 2 (subtract)"]
    D --> E["F4. Preferred days: share of classes on the<br/>teacher's preferred days, x 50 (add)"]
    E --> F["F5. Requested times: share of classes in times a teacher<br/>asked for in an approved request, x 60 (add)"]
    F --> G["F6. Room efficiency: average empty seats per class,<br/>x 0.5 (subtract)"]
    G --> J{F7. Incremental update?}
    J -- Yes --> K["Stability: for each re-placed class,<br/>teacher changed 20, room changed 3, time changed 1 (subtract);<br/>placement: 120 per step of the update's time order (add)"]
    J -- No --> L
    K --> L[/Return the score: higher is better/]
    L --> M([End])
```

| Step | Term | Effect on the score |
|---|---|---|
| F1–F2 | **Hard rules.** Each violation of: teacher qualified for the subject; teacher not double-booked; teacher not in an unavailable time and not outside their teaching time (Morning, Afternoon and/or Evening); room not double-booked (online classes need no room); section not double-booked (the same program, section name, semester and school year never has two classes at once, online or not); laboratory class in a laboratory, online class with no room; enough seats; fixed day/period respected; and every subject can be placed at all (it has a qualified teacher and, for a laboratory class, a lab big enough). | −1000 each |
| F2b | **Overload**: every hour a teacher is given above their maximum (Full-time 24, Part-time 12; a laboratory unit counts 3 hours). | −300 per hour |
| F3 | **Workload balance**: variance of total teaching units per teacher (0 = perfectly even). | −2 × variance |
| F4 | **Preferred days**: share of classes on the teacher's preferred days (0 to 1). | +50 × share |
| F5 | **Requested times**: share of classes placed in times a teacher asked for in an approved "prefer instead" request. It is 0 when no teacher has such times. | +60 × share |
| F6 | **Room efficiency**: average empty seats per class (online classes count as 0). | −0.5 × average |
| F7 | **Stability and placement** (only during an incremental update): for each class being re-placed, a changed teacher, room or time costs 20 / 3 / 1. A class that keeps its teacher also scores for where it lands, in the order chart 3 uses (step U6): its own time 4, a time the teacher asked for 3, another time on that day 2, a preferred day 1, any other time 0, times 120. This keeps the GA polish from undoing that order. | −20 / −3 / −1; +120 per step |

Because −1000 is far larger than every other term, any schedule with a hard-rule violation scores below every conflict-free schedule. The GA therefore removes conflicts first, then improves fairness, preferences and room use.

**Over the maximum** is a hard rule: a teacher's maximum comes from their employment status (Full-time 24 hours a week, Part-time 12), and a teacher over it is a conflict on Conflict Detection. During the search it is scored by the hour (300 each, more than all the preference terms together) instead of 1000, so the GA can bring the hours down step by step. When the GA ends, a class that would still leave its teacher over the maximum waits for a teacher instead, and Conflict Detection lists it under *Classes waiting for a teacher with room*.

---

## 3. Incremental update (`repairSchedule`)

```mermaid
flowchart TD
    A([Start: Update affected classes]) --> B[/Input: current schedule +<br/>today's faculty, rooms and subjects/]
    B --> C["Find affected classes: each class that breaks a rule;<br/>for a double-booking only the later class;<br/>new subjects with no place yet"]
    C --> D{Any affected classes?}
    D -- No --> E[/Output: schedule unchanged,<br/>no classes needed to move/]
    E --> Z([End])
    D -- Yes --> F[Freeze every other class:<br/>its teacher, room and time are taken]
    F --> G["List options for each affected class, best first:<br/>same teacher, then qualified teachers with room under<br/>their maximum (least loaded first), then the rest;<br/>its own time if still allowed, then requested times,<br/>other times on those days, preferred days, other times;<br/>same room first; never an unavailable time"]
    G --> H{A free option exists?<br/>teacher, room and section all free}
    H -- Yes --> I[Place the class there]
    H -- No --> H2{Is the schedule locked?}
    H2 -- Yes --> L2["Keep the old place exactly;<br/>list the class as not placed, with the reason"]
    L2 --> M
    H2 -- No --> J["Make room: try an option held by up to three other classes<br/>(the teacher's, the room's, the section's),<br/>move those classes to free places of their own"]
    J --> K{Blocking classes<br/>could be moved?}
    K -- Yes --> I
    K -- No --> L[Undo the attempt; keep the old place<br/>so it still shows as a conflict]
    I --> M{More affected classes?}
    L --> M
    M -- Yes --> H
    M -- No --> N["Small GA run on ONLY the re-placed classes<br/>(every other class locked): 100 generations,<br/>40 schedules, 30% mutation, stability penalty"]
    N --> O[Compare with the old schedule:<br/>list every class that moved, from - to]
    O --> O2{Is the schedule locked?}
    O2 -- No --> P[/Output: updated schedule, What changed list,<br/>status Pending Review/]
    P --> Z
    O2 -- Yes --> Q[/"Show the changes; nothing is changed yet"/]
    Q --> R{Apply?}
    R -- No --> Z
    R -- Yes --> S[/"Output: exactly the changes shown,<br/>status stays Approved"/]
    S --> Z
```

| Step | Symbol | What happens |
|---|---|---|
| U1 | Oval | **Start** (Update affected classes). |
| U2 | Parallelogram | **Input**: the current schedule and today's data (for example after an approved availability change, a new subject or a deleted room). |
| U3 | Rectangle | **Find affected classes**: every class that breaks a hard rule. For a double-booking (of a teacher, a room or a section) only the later class is affected, so as few classes as possible move. A newly added subject with no place is also affected. |
| U4 | Diamond | Any affected classes? **No** → output "no classes needed to move" and end. **Yes** → continue. |
| U5 | Rectangle | **Freeze** every other class. |
| U6 | Rectangle | **Rank options** for each affected class: its current teacher first, then qualified teachers who still have room under their maximum units (least loaded first), and last those it would take over their maximum. Times in this order: the class's own time if it is still allowed (for example when only its room was removed), the times the teacher asked for in an approved *Prefer instead* request, other times on those days, the teacher's preferred days, then other times (ties in week order). Its current room first. Times the teacher is unavailable, or that are outside their teaching time, are never used. |
| U7 | Diamond | Is any option free (the teacher, the room and the class's section have nothing else at that time)? **Yes** → place the class (U9). **No** → U8. |
| U8 | Rectangle + diamond | **Make room**: take an option held by up to three other classes (the one holding the teacher, the room or the section's students) and move those classes to free places. If they cannot all be moved, undo everything and leave the class where it was (it still shows as a conflict). **On a locked schedule** this step is left out: no other class ever moves, the class keeps its place exactly (the GA in U10 does not touch it), and it is listed as not placed, with the reason. |
| U9 | Rectangle | Place the class. Repeat U7 to U9 for every affected class. |
| U10 | Rectangle | **GA polish** on only the re-placed classes (affected classes plus any that were moved to make room). Every other class is locked. 100 generations, 40 schedules, 30% mutation, and the stability penalty (chart 2, F7) so the smallest change wins. |
| U11 | Rectangle | Compare with the old schedule and list every class that moved (from → to). |
| U12 | Parallelogram | **Output**: the updated schedule and the "What changed" list. Approval status *Pending Review*. **On a locked schedule** the changes are shown first; **Apply** makes exactly those and the status stays *Approved*, Cancel changes nothing. |
| U13 | Oval | **End**. |

---

## 4. Giving classes to a teacher (`giveClasses`)

A fixed rule, without random numbers: the same situation always gives the same list, so what is shown first is what is applied. In every step only classes of the teacher's subject areas, at times when they are free, available and teach, and never past their maximum units.

```mermaid
flowchart TD
    A([Start: Give classes]) --> B[/"Input: the current schedule; the teacher's<br/>subject areas, maximum units and times"/]
    B --> C["Classes nobody could teach until now, and new ones still waiting:<br/>the first free time, preferred days first,<br/>and the smallest free lab that fits"]
    C --> D["Classes whose teacher is no longer in the list<br/>(day, time and room stay)"]
    D --> E{"Is a teacher over their maximum, with<br/>a class this teacher could take?"}
    E -- Yes --> F[Take one class of the most overloaded teacher]
    F --> E
    E -- No --> G{"Is this teacher below the fair share, and would a class<br/>bring them nearer to it, without its teacher<br/>ending below them?"}
    G -- Yes --> H[Take one class of the busiest teacher<br/>who shares a subject area]
    H --> G
    G -- No --> I{Any classes found?}
    I -- No --> J[/"Say why there is nothing to give"/]
    J --> Z([End])
    I -- Yes --> K[/"Show the list; any line can be unticked"/]
    K --> L{Apply?}
    L -- No --> Z
    L -- Yes --> M[/"Output: the ticked classes have the new teacher;<br/>a new version; a locked schedule stays Approved"/]
    M --> Z
```

| Step | Symbol | What happens |
|---|---|---|
| G1 | Oval | **Start** (Give classes: from the question after Add Faculty, the Faculty list, or Class Schedules → By Faculty). |
| G2 | Parallelogram | **Input**: the current schedule and the teacher's subject areas, maximum units, unavailable times, teaching time and preferred days. |
| G3 | Rectangle | Classes **nobody could teach** until now, and **new classes still waiting** to be placed: the first free time, preferred days first, and for a laboratory class the smallest free lab that fits. A class somebody removed by hand stays removed. |
| G4 | Rectangle | Classes whose teacher **is no longer in the list**. From here on only the teacher changes; day, time and room stay. |
| G5 | Diamond + rectangle | While a teacher is **over their maximum**: take one class of the most overloaded one, until they are within it. |
| G6 | Diamond + rectangle | While the teacher carries less than the **fair share** (their maximum × all units of the teachers who share one of their areas ÷ all those teachers' maximums): take one class of the **busiest** of them (the largest share of their own maximum), if it brings the teacher nearer to the fair share and its teacher does not end below them. |
| G7 | Diamond | Any classes? **No** → say why: no class needs these areas, no room for one more class, never free when those classes are, or the loads are about even. |
| G8 | Parallelogram | **Show the list**: each class with its day, time, room and whom it comes from (their units before → after). Unticking a line recalculates the numbers and adds no other line. |
| G9 | Diamond | Apply? **No** → nothing changes. |
| G10 | Parallelogram | **Output**: exactly the ticked classes have the new teacher; a new version in Schedule History; a notification for each teacher concerned. A locked schedule stays *Approved*. |
| G11 | Oval | **End**. |

Ties in steps G4 to G6 go to the teacher's preferred days, then to the earlier time.

---

## Settings used by the app

| Setting | Full generation | Incremental update |
|---|---|---|
| Population size | 50 | 40 |
| Maximum generations | 140 | 100 |
| Starting mutation rate per gene | 8%, falling to 1.6% | 30%, falling to 6% |
| Elitism | best 10% (5 schedules) | best 10% (4 schedules) |
| Tournament size | 4 | 4 |
| Crossover | single point | single point |
| Early stop | best score unchanged for 20 generations and no hard-rule violation (except subjects that cannot be placed at all) | same |
| Genes that may change | all | only the re-placed classes |
