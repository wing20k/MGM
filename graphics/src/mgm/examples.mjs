// Show me (16 Nov 2026): a few examples per graphic, each showing off something people who already use the app may
// not know is there. The first is the graphic's own `example` (registry.ts), the simplest. Each carries its settings as
// well as made-up words and data, so it shows the feature; Clear example puts back everything that was there. Made-up
// words only, as `example` is, and no pictures (they'd need uploads); maps and drawn extras are fine.
// Plain JavaScript (types in examples.d.mts), so the export check renders every example too.

import { YEAR_WALL_CODE } from "./yearWallCode.mjs";
import { CORKBOARD, CYCLE, DAWN, DRAWN_ON_SHOT, FILLING, FILM_STRIP } from "./customExamples.mjs";

const STATS3 = [
  { value: 18, suffix: "%", label: "less energy used", visual: "ring" },
  { value: 7, label: "new labs", visual: "tiles" },
  { value: 2400, label: "students", visual: "columns" },
];

/** The examples after the basic one, by graphic. */
export const MORE_EXAMPLES = {
  stats: [
    { name: "Three, each with its visual", about: "A ring, tiles and rising columns, counting up together.", props: { stats: STATS3 } },
    { name: "A year and a count", about: "Comma set to 1000 for the year, so it shows 2026; Pop in.", props: { count: "pop", stats: [{ value: 2026, commas: false, label: "the year it opens", visual: "none" }, { value: 12500, label: "students", visual: "none" }] } },
    { name: "One after another", about: "Show them: One after another. Each takes the whole space in turn.", props: { arrange: "inTurn", durationInSeconds: 9, stats: STATS3 } },
    { name: "Stacked down the screen", about: "Show them: Stacked. Rows, each visual beside its figure.", props: { arrange: "stacked", stats: STATS3 } },
    { name: "Straight over footage", about: "Stage › Layout: Over footage, with a soft shadow so it reads on a shot.", props: { backdrop: "footage", textEdge: "shadow", stats: STATS3.slice(0, 2) } },
    { name: "In a pop-up box", about: "Layout: Pop-up box, over footage, with a ring.", props: { layout: "box", stats: [{ value: 42, suffix: "%", label: "agree", visual: "ring" }] } },
    { name: "People", about: "Visual: People. Out of 10 draws ten people and colours in as many as the number.", props: { stats: [{ value: 3, label: "in 10 learners study part time", visual: "people", outOf: 10 }, { value: 7, label: "in 10 finish within a year", visual: "people", outOf: 10 }] } },
  ],
  chart: [
    {
      name: "Several series",
      about: "A first line naming the series (Year, Home, Overseas…) gives bars side by side and a key.",
      props: { title: "Intake by year", charts: [{ chartType: "bar", dataText: "Year, Home, Overseas, Online\n2022, 120, 80, 40\n2023, 130, 95, 60\n2024, 140, 90, 85\n2025, 150, 110, 95" }] },
    },
    {
      name: "This year against last",
      about: "Several series as sideways bars, with % after.",
      props: { title: "Where our students come from", charts: [{ chartType: "bar", horizontal: true, suffix: "%", dataText: "Region, 2023, 2024\nHome region, 38, 40\nRest of country, 27, 25\nEurope, 12, 11\nRest of world, 23, 24" }] },
    },
    {
      name: "Two lines",
      about: "Several series as lines. A missing number (Offers in 2021) is stepped over.",
      props: { title: "Applications and offers", charts: [{ chartType: "line", dataText: "Year, Applications, Offers\n2019, 10, 6\n2020, 14, 8\n2021, 13,\n2022, 20, 12\n2023, 26, 15" }] },
    },
    {
      name: "Bars one by one",
      about: "Timing: Grow one by one. Each bar has its own time, to drag or set from Resolve markers.",
      props: { grow: "oneByOne", growSeconds: 3, title: "Where our students come from", charts: [{ chartType: "bar", dataText: "Home region, 38\nRest of country, 27\nEurope, 12\nNorth America, 14\nRest of world, 9", suffix: "%" }] },
    },
    {
      name: "A chart, a pie and a stat",
      about: "Add a chart, stat or picture: up to three side by side, each with its own title.",
      props: {
        title: "Our students",
        charts: [
          { chartType: "bar", title: "By region", dataText: "Home region, 38\nRest of country, 27\nEurope, 12\nWorld, 23", suffix: "%" },
          { chartType: "pie", title: "Full time", dataText: "Full time, 82\nPart time, 18", suffix: "%", doughnut: true },
          { chartType: "stat", title: "Graduating", value: 94, suffix: "%", label: "go on to work or study", visual: "ring" },
        ],
      },
    },
    {
      name: "One after another",
      about: "Show them: One after another. Each chart takes the whole space, going as the next comes in.",
      props: {
        arrange: "inTurn",
        durationInSeconds: 12,
        title: "A year in numbers",
        charts: [
          { chartType: "line", title: "Applications", dataText: "2019, 10\n2020, 14\n2021, 13\n2022, 20\n2023, 26" },
          { chartType: "pie", title: "Where they're from", dataText: "Home region, 38\nRest of country, 27\nEurope, 12\nWorld, 23", suffix: "%" },
          { chartType: "stat", title: "Graduating", value: 94, suffix: "%", label: "go on to work or study", visual: "ring" },
        ],
      },
    },
    {
      name: "Ranges",
      about: "Chart: Range. Five numbers a row: lines to the ends, a bar over the middle half, a mark at the middle. Shown as minutes.",
      props: {
        title: "Typical length by course type",
        charts: [
          {
            chartType: "range",
            valueFormat: "minutes",
            axisMax: 30,
            note: "The bar shows the middle half, the mark is the middle value, and the lines reach the lowest and highest.",
            dataText: "Undergraduate, 1,200 videos, 3.5, 6, 9.4, 14, 21\nShort courses, 414 videos, 2, 4, 6.2, 10.2, 15.2\nPostgraduate, 860 videos, 5, 8.2, 12.6, 18, 34",
          },
        ],
      },
    },
    {
      name: "Highlight one",
      about: "Highlight: one bar in another colour, lit once the bars are in, the rest faded back. A line across at the average.",
      props: {
        title: "Where our students come from",
        charts: [{ chartType: "bar", suffix: "%", dataText: "Home region, 38\nRest of country, 27\nEurope, 12\nNorth America, 14\nRest of world, 9", highlight: "Europe", highlightAt: "time", highlightColour: "#F5B335", across: { kind: "average" } }],
      },
    },
    {
      name: "A target",
      about: "A line across: Target, at a number you give, drawn in once the bars have grown.",
      props: { title: "Courses with captions", charts: [{ chartType: "bar", horizontal: true, suffix: "%", dataText: "Arts, 82\nScience, 64\nMedicine, 91\nSocial science, 73", across: { kind: "target", value: 80 } }] },
    },
    {
      name: "Straight over footage",
      about: "Stage › Layout: Over footage. No background, a soft shadow round everything, ProRes 4444.",
      props: { backdrop: "footage", textEdge: "shadow", title: "Where our students come from", charts: [{ chartType: "bar", dataText: "Home region, 38\nRest of country, 27\nEurope, 12\nWorld, 23", suffix: "%" }] },
    },
  ],
  quote: [
    { name: "Line by line", about: "The quote appears a line at a time; the attribution follows.", props: { reveal: "lines", quote: "The best research starts with a question you can't stop thinking about, and a method you can explain to anyone.", attribution: "Name", role: "Role" } },
    {
      name: "Questions, stacked",
      about: "Add a quote; Show them: Stacked. No attribution, for questions to the viewer.",
      props: { arrange: "stacked", quote: "What would you do differently next time?", attribution: "", more: [{ quote: "And what would you keep the same, and why?", attribution: "" }, { quote: "Who else should you ask?", attribution: "" }] },
    },
    {
      name: "One after another",
      about: "Show them: One after another. Each quote takes the whole space in turn, at one size.",
      props: { arrange: "inTurn", durationInSeconds: 10, quote: "A short quote goes here, in the speaker's own words.", attribution: "Name", role: "Role", more: [{ quote: "A second quote, a little longer, so the two share one text size.", attribution: "Another name", role: "Role" }] },
    },
    { name: "Straight over footage", about: "Stage › Layout: Over footage, with a soft shadow so it reads on a shot.", props: { backdrop: "footage", textEdge: "shadow", quote: "A short quote goes here, in the speaker's own words.", attribution: "Name", role: "Role" } },
    { name: "On a side panel", about: "Layout: Side panel, sliding in over footage beside the speaker.", props: { layout: "panel", reveal: "lines", quote: "A longer quote that runs onto a few lines, so the reveal shows.", attribution: "Name" } },
  ],
  framed: [
    { name: "A key term", about: "Kind: Key term, with its meaning underneath.", props: { style: "corners", kind: "keyTerm", text: "Photosynthesis", detail: "How plants turn light into food" } },
    { name: "A question for the viewer", about: "Kind: Question, with a small line above and a hint below.", props: { style: "box", kind: "question", eyebrow: "Think about", text: "What makes a *good* question?", detail: "One you can test" } },
    {
      name: "Two questions in turn",
      about: "Add another question: the second replaces the first (or build them up).",
      props: { durationInSeconds: 10, style: "box", kind: "question", eyebrow: "Discussion question", text: "What would you do differently next time?", more: [{ kind: "question", text: "And what would you keep the same?" }] },
    },
    { name: "A section title", about: "Kind: Section title, on the brand background, with a side rule.", props: { style: "side", kind: "section", eyebrow: "Part 2", text: "Methods", backdrop: "brand" } },
    { name: "Words that slam in", about: "Style: Slam, on the brand background. *Stars* mark the words to highlight.", props: { style: "slam", backdrop: "brand", text: "Every great story\nstarts with a *question*" } },
    { name: "Typed over footage", about: "Style: Typewriter, with a soft shadow, in the lower left.", props: { style: "typewriter", textEdge: "shadow", place: "lowerLeft", text: "Recorded in the lab, March 2026" } },
    { name: "A stack of capitals", about: "Style: Stack, with a Hollow mark so *starred* words become outlined capitals.", props: { style: "stack", mark: "outline", textEdge: "shadow", place: "topLeft", text: "*Demand*\nfor job roles\nof the future" } },
    {
      name: "With extras",
      about: "Extras tab: a hand-drawn circle with an arrow and words, drawing on, and a drawn arrow on its own time.",
      props: {
        style: "plain",
        textEdge: "shadow",
        text: "Look at this",
        extras: [
          { id: "ex-circle", kind: "scribble", x: 0.62, y: 0.14, w: 0.2, h: 0.32, draw: true, pen: "clean", rough: 0.5, pointer: { x: 0.42, y: 0.72 }, text: "The new lab" },
          { id: "ex-arrow", kind: "arrow", x: 0.22, y: 0.32, w: 0.17, h: 0.14, draw: true, lineStyle: "drawn", curve: -0.45 },
        ],
        itemTimes: { "extra:ex-circle": { at: 1.2 }, "extra:ex-arrow": { at: 2 } },
      },
    },
  ],
  table: [
    { name: "Column by column", about: "Comes in: Columns, with shaded bands.", props: { reveal: "columns", tableStyle: "bands", title: "Staff and students", dataText: "Year\t2023\t2024\t2025\nStudents\t100\t120\t135\nStaff\t20\t22\t25" } },
    { name: "On a side panel", about: "Layout: Side panel, over footage.", props: { layout: "panel", title: "Three ways to collect the data", dataText: "Method\tShows\nSurvey\tHow common it is\nInterviews\tWhy people act\nObservation\tWhat they do" } },
    {
      name: "Two tables",
      about: "Add a table: a second beside the first, coming in once it's in.",
      props: { title: "Before and after", dataText: "Before\tScore\nGroup A\t12\nGroup B\t15", more: [{ heading: "After", dataText: "After\tScore\nGroup A\t18\nGroup B\t16" }] },
    },
  ],
  timeline: [
    {
      name: "Down, with a note",
      about: "Runs Down, dots in several colours, and a note at the end.",
      props: { direction: "down", colours: "multi", note: "And it carries on", title: "How the project grew", points: [{ date: "2019", label: "The project begins" }, { date: "2021", label: "First results" }, { date: "2023", label: "Tested" }, { date: "2025", label: "The policy changes" }] },
    },
    {
      name: "Stops at each point",
      about: "The line rests at each point: a still frame to cut or freeze on in Resolve.",
      props: { lineMove: "stops", title: "How the project grew", points: [{ date: "2019", label: "The project begins" }, { date: "2021", label: "First results are published" }, { date: "2023", label: "The findings are tested" }, { date: "2025", label: "The policy changes" }] },
    },
    { name: "On a side panel", about: "Layout: Side panel, beside the speaker.", props: { layout: "panel", title: "How the project grew over the years", note: "And it carries on", points: [{ date: "2019", label: "The project begins" }, { date: "2021", label: "First results" }, { date: "2023", label: "Tested" }, { date: "2025", label: "The policy changes" }] } },
  ],
  custom: [
    {
      name: "Drawn on the shot",
      about: "Straight over footage: a circle and an arrow draw themselves on, as if on the lens, with words. Move them under 3. Adjust it › Move things.",
      props: {
        freeRein: true,
        backdrop: "footage",
        noCard: true,
        animation: "out",
        durationInSeconds: 6,
        description:
          "Drawn on the shot. A hand-drawn circle sketches itself round something in the video, a little more than once round, then an arrow curves to it from a label, whose words write in from the left. White lines with a faint dark edge so they read on a bright shot. Then it holds.",
        code: DRAWN_ON_SHOT,
      },
    },
    {
      name: "A cycle",
      about: "Brand, on the background: four steps round a circle, lit in turn by a dot going round. Change the words and laps under 3. Adjust it.",
      props: {
        freeRein: false,
        durationInSeconds: 10,
        description:
          "A cycle of four steps round a circle: Plan, Make, Test, Learn, with words in the middle. The track draws round, the steps pop in, then a dot travels round and each step lights in the highlight colour as it passes, its words going bold. It eases to a stop at the top.",
        code: CYCLE,
      },
    },
    {
      name: "Filling up",
      about: "Brand, on the background: a grid of figures, some filling in to show a share (1 in 4), with big words beside it.",
      props: {
        freeRein: false,
        durationInSeconds: 8,
        description:
          "Filling up to show a share. A grid of 40 simple figures (a head and shoulders) pops in, then 10 of them fill in with the highlight colour one after another, and big words, 1 in 4, come in on the right with a line under them: of us cycle to work.",
        code: FILLING,
      },
    },
    {
      name: "An illustrated scene",
      about: "Free rein, on a card: the sea at dawn, with the sun rising, stars fading, birds crossing and a slow push-in. What a chatbot can paint when it's let loose.",
      props: {
        freeRein: true,
        durationInSeconds: 10,
        description:
          "An illustrated scene: the sea at dawn. The sky goes from night to dawn as the sun rises out of the sea, the stars fade, hazy headlands sit on the horizon, the sun's path shimmers on the waves, a few birds cross, and the camera pushes in slowly. A caption, A new day, fades in near the end.",
        code: DAWN,
      },
    },
    {
      name: "A wall of photos into the year",
      about: "Add a photo set (a year's screen grabs, say): they build a wall, then fly into the year. Change the number and timings under 3. Adjust it.",
      keep: ["photos"],
      props: {
        freeRein: true,
        backdrop: "footage",
        noCard: true,
        animation: "out",
        durationInSeconds: 10,
        description:
          "A wall of photos that turns into the year. The photo set pops in, one tile after another, until it's a full-screen wall of 16:9 tiles with small gaps, rounded corners and a thin light edge. Then the tiles fly into the year in big 3 x 5 pixel digits, one photo per pixel, sweeping left to right, while the rest fall away. A shine crosses the number, and it holds there until the app fades it out.",
        code: YEAR_WALL_CODE,
      },
    },
    {
      name: "Photos pinned to a board",
      about: "Add a photo set (3 or 30): polaroids drop onto a corkboard one after another, tilted, and are pinned. Free rein, on a card.",
      keep: ["photos"],
      props: {
        freeRein: true,
        durationInSeconds: 8,
        description:
          "Photos pinned to a board. The photo set drops onto a corkboard in a wooden frame one after another, each a polaroid with a white border, a little tilted, landing with a small bounce and a shadow, then pinned with a coloured pin. They spread over the board in a loose grid, as big as fits.",
        code: CORKBOARD,
      },
    },
    {
      name: "A film strip",
      about: "Add a photo set: strips of film run across the shot, the photos as frames, slowing to a stop. Straight over footage, with the footage showing through the sprocket holes.",
      keep: ["photos"],
      props: {
        freeRein: true,
        backdrop: "footage",
        noCard: true,
        durationInSeconds: 10,
        description:
          "A film strip. Two strips of film, tilted a little, run across the frame in opposite directions, the photo set as their frames (16:9), with sprocket holes cut through so the video shows. They run steadily, then slow to a stop near the end.",
        code: FILM_STRIP,
      },
    },
  ],
  flowchart: [
    { name: "Words on the arrows", about: "Outlined boxes, with words on the arrows between them.", props: { boxStyle: "outline", steps: [{ text: "Plan", arrow: "then" }, { text: "Do" }, { text: "Check", arrow: "and finally" }, { text: "Act" }] } },
    {
      name: "Lit in turn, on a card",
      about: "All there, lit in turn, running down, on a white card.",
      props: { direction: "down", play: "highlight", highlight: "moves", card: "#ffffff", boxColour: "#bdbdbd", arrowColour: "#bdbdbd", stagger: 1, steps: [{ text: "Raw data", arrow: "transform" }, { text: "Representation", arrow: "map" }, { text: "Presentation", arrow: "view" }, { text: "View" }] },
    },
    { name: "On a side panel", about: "Layout: Side panel; each step stays lit.", props: { layout: "panel", side: "right", play: "highlight", highlight: "stays", title: "Steps", steps: [{ text: "One", note: "first" }, { text: "Two", arrow: "next" }, { text: "Three" }] } },
  ],
};
