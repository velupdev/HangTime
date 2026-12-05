import { Dialog } from "@/components/dribble/ui/dialog";

const tips = [
  "Use the front camera so you can see the targets while you dribble. Flip switches to the rear camera.",
  "Prop the phone about 6 feet away, near waist height. You should see your hips and the floor.",
  "In the mirror view, your right hand is on the right side of the screen. If a drill looks backwards, tap Swap sides.",
  "A window or a lamp is enough light. A very orange wall or floor will confuse the tracker.",
  "When you start a drill or the 30-second timer, hold the ball on your body. Chest if you're shorter, hips if you're taller. Step forward or back until the circle fills up. That sets your distance from the camera. Use the same spot every time. If the lock misses, tap the ball, or reset to the usual orange.",
  "Start counting for free practice, or play the 30-second challenge. Without Plus, the best stays on this phone. With Plus, a finished round asks you to save or discard it. Stopping early keeps it off the roster. The video stays on this phone.",
  "Open Tune to see the trail, each counted bounce, and the frames per second.",
  "If a hand covers the ball, the ring disappears until orange shows again.",
];

function HelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Set the phone"
      description="The video is processed on the phone. Nothing is uploaded."
    >
      <ul className="space-y-3 text-sm leading-snug font-medium">
        {tips.map((tip) => (
          <li key={tip} className="flex gap-2">
            <span className="mt-1 size-2 shrink-0 rounded-full bg-hoop" aria-hidden />
            <span>{tip}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export { HelpDialog };
