import { useCallback, useMemo, useState } from "react";
import { Button, Popover, Text, Toolbar, Tooltip } from "@envsemble/envui";
import { ChangeNavigation, ChangesOverview } from "./ChangesOverview";
import { CHANGE_LABELS, cachedRollup, changeGlyph, rowFor } from "./changes";

/**
 * The changes in brief, as the band says them: each kind's glyph and count in
 * its colour (+11 ~4 −2), and the same in words for assistive technology.
 */
function summarize(rollup) {
  const kinds = rollup.groups
    .map((group) => ({
      status: group.status,
      label: group.label,
      count: group.elements.length + group.relations.length,
    }))
    .filter((kind) => kind.count > 0 && CHANGE_LABELS[kind.status]);
  return {
    marks: kinds.map((kind) => (
      <span
        key={kind.status}
        className="change-count"
        data-change={kind.status}
      >
        {changeGlyph(kind.status)}
        {kind.count}
      </span>
    )),
    words: kinds
      .map((kind) => `${kind.count} ${kind.label.toLowerCase()}`)
      .join(", "),
  };
}

/**
 * Reviewing a proposal: the rolled-up changes, fading unchanged elements, and
 * stepping through changes. `review` is `{ comparison, baselineDate }`, or
 * null outside a proposal; `model` and `views` are the change view's. A
 * change chosen in the overview, or stepped to, is selected and framed on the
 * canvas.
 */
export function useChangeReview({
  review,
  model,
  views,
  selected,
  choose,
  hover,
}) {
  // The rollup is shared with the band's summary, computed once per
  // comparison.
  const rollup = useMemo(
    () => (review ? cachedRollup(review.comparison, model, views) : null),
    [review, model, views],
  );
  const [fade, setFade] = useState(true);
  const current = rollup && selected ? rowFor(rollup, selected, model) : null;
  const position = current ? rollup.navigable.indexOf(current) : -1;
  const total = rollup?.navigable.length || 0;
  const open = useCallback(
    (row) => {
      if (row?.target) choose(row.target.id);
    },
    [choose],
  );
  const step = useCallback(
    (delta) => {
      if (!rollup) return;
      const next =
        position < 0 ? (delta > 0 ? 0 : total - 1) : position + delta;
      // At either end there is nothing further; the button stays focused.
      if (next < 0 || next >= total) return;
      open(rollup.navigable[next]);
    },
    [rollup, position, total, open],
  );
  // The overview keeps one element while its inputs stay the same, so a hover
  // elsewhere in the viewer does not rebuild the list.
  const baselineDate = review?.baselineDate;
  const profile = model.document?.profile;
  const activeKey = current?.key;
  const content = useMemo(
    () =>
      rollup ? (
        <ChangesOverview
          rollup={rollup}
          baselineDate={baselineDate}
          profile={profile}
          active={activeKey}
          onSelect={open}
          onHover={hover}
        />
      ) : null,
    [rollup, baselineDate, profile, activeKey, open, hover],
  );
  if (!rollup) return null;
  // The list's header: the previous and next change, and where you are.
  const navigation = (
    <ChangeNavigation
      position={position}
      total={total}
      // Two keys between the same tables differ by their names.
      name={
        current?.label && current.label !== current.name
          ? `${current.name}, ${current.label}`
          : current?.name
      }
      onStep={step}
    />
  );
  return {
    rollup,
    fade,
    position,
    total,
    /** Whether what stays the same fades, and setting it (the View menu's). */
    setFade,
    /**
     * The changes on the band, in brief (+11 ~4 −2); pressed, the list of
     * them in a popover, with stepping through them. The diagram carries the
     * changes in its colours; the list is there when wanted.
     */
    controls: () => {
      // A proposal with no changes has nothing to sum up: no summary.
      if (!rollup.count) return null;
      const summary = summarize(rollup);
      const words = `Changes${baselineDate ? ` since the capture of ${baselineDate}` : ""}: ${summary.words}`;
      return (
        <Popover
          aria-label="Changes in this proposal"
          side="bottom"
          align="end"
          width="lg"
          trigger={
            // The counts in words on hover, for those who do not read the
            // glyphs, and what they are counted against.
            <Tooltip content={words}>
              <Toolbar.Item
                render={
                  <Button
                    variant="ghost"
                    className="changes-summary"
                    aria-label={words}
                  >
                    {summary.marks}
                  </Button>
                }
              />
            </Tooltip>
          }
        >
          <div className="coord-portal changes-popover">
            <div className="changes-popover-head">
              <Text
                render={<h2 />}
                variant="title"
                className="changes-popover-title"
              >
                {`${rollup.count} ${rollup.count === 1 ? "change" : "changes"}`}
              </Text>
              {navigation}
            </div>
            {content}
          </div>
        </Popover>
      );
    },
  };
}
