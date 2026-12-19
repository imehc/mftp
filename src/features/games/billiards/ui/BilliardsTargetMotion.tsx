import gsap from "gsap";
import { Component, createRef, type ReactNode } from "react";

import { prefersReducedMotion } from "~/lib/motion";

interface Props {
  sequence: number;
  children: ReactNode;
}

interface Position {
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  copy: HTMLElement;
}

/** 提交前捕获屏幕上的真实位置，让换父容器和中途打断都从当前画面衔接。 */
export class BilliardsTargetMotion extends Component<Props> {
  private host = createRef<HTMLDivElement>();
  private animations: gsap.core.Tween[] = [];
  private leaving: HTMLElement[] = [];
  private motion?: MediaQueryList;

  private stop = () => {
    for (const animation of this.animations) animation.progress(1).kill();
    for (const element of this.leaving) element.remove();
    this.animations = [];
    this.leaving = [];
  };

  private visibility = () => {
    if (document.hidden) this.stop();
  };

  componentDidMount() {
    this.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.motion.addEventListener("change", this.stop);
    document.addEventListener("visibilitychange", this.visibility);
  }

  componentWillUnmount() {
    this.stop();
    document.removeEventListener("visibilitychange", this.visibility);
    this.motion?.removeEventListener("change", this.stop);
  }

  getSnapshotBeforeUpdate(): Map<string, Position> {
    const positions = new Map<string, Position>();
    const host = this.host.current;
    if (!host) return positions;
    host.querySelectorAll<HTMLElement>("[data-ball-motion]").forEach((node) => {
      const box = node.getBoundingClientRect();
      positions.set(node.dataset.ballMotion!, {
        x: box.left,
        y: box.top,
        width: box.width,
        height: box.height,
        opacity: Number(getComputedStyle(node).opacity),
        copy: node.cloneNode(true) as HTMLElement,
      });
    });
    return positions;
  }

  componentDidUpdate(
    previous: Props,
    _: unknown,
    positions: Map<string, Position>,
  ) {
    // 思考、提名或弹层更新不重启同一杆尚未结束的离场与补位。
    if (this.props.sequence === previous.sequence) return;
    this.stop();
    const host = this.host.current;
    if (
      !host ||
      document.hidden ||
      prefersReducedMotion() ||
      this.props.sequence < previous.sequence
    )
      return;
    const nodes = [...host.querySelectorAll<HTMLElement>("[data-ball-motion]")];
    const remaining = new Set(nodes.map((node) => node.dataset.ballMotion!));
    // 先让进球原地缩小，再移动仍在台面上的球；新布局先用反向位移冻结。
    const leaving = [...positions.keys()].some((id) => !remaining.has(id));
    const delay = leaving ? 0.16 : 0;
    const origin = host.getBoundingClientRect();
    nodes.forEach((node) => {
      const id = node.dataset.ballMotion!;
      const from = positions.get(id);
      positions.delete(id);
      const box = node.getBoundingClientRect();
      const x = from ? from.x - box.left + (from.width - box.width) / 2 : 0;
      const y = from ? from.y - box.top + (from.height - box.height) / 2 : 0;
      const scaleX = from && box.width ? from.width / box.width : 0.85;
      const scaleY = from && box.height ? from.height / box.height : 0.85;
      if (
        from &&
        Math.abs(x) < 0.5 &&
        Math.abs(y) < 0.5 &&
        Math.abs(scaleX - 1) < 0.01 &&
        Math.abs(scaleY - 1) < 0.01
      )
        return;
      this.animations.push(
        gsap.fromTo(
          node,
          {
            x,
            y,
            opacity: from?.opacity ?? 0,
            scaleX,
            scaleY,
          },
          {
            x: 0,
            y: 0,
            opacity: 1,
            scale: 1,
            delay,
            duration: from ? 0.28 : 0.2,
            ease: "power3.out",
            clearProps: "transform,opacity",
          },
        ),
      );
    });
    // 离场副本不占布局，也不重复播报；后续平移等缩小结束后开始。
    for (const from of positions.values()) {
      const copy = from.copy;
      copy.removeAttribute("data-ball-motion");
      copy.setAttribute("aria-hidden", "true");
      Object.assign(copy.style, {
        position: "absolute",
        left: `${from.x - origin.left}px`,
        top: `${from.y - origin.top}px`,
        width: `${from.width}px`,
        height: `${from.height}px`,
        margin: "0",
        transform: "none",
        pointerEvents: "none",
      });
      host.appendChild(copy);
      this.leaving.push(copy);
      this.animations.push(
        gsap.to(copy, {
          scale: 0,
          opacity: 0,
          duration: 0.16,
          ease: "power2.out",
          onComplete: () => copy.remove(),
        }),
      );
    }
  }

  render() {
    return (
      <div ref={this.host} className="relative">
        {this.props.children}
      </div>
    );
  }
}
