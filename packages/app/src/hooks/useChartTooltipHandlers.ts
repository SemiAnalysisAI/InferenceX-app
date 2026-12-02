import * as d3 from 'd3';
import { useCallback } from 'react';
import {
  computeTooltipPosition,
  getTooltipContainerGeometry,
  invalidateTooltipGeometry,
  nearestPoint,
} from '@/lib/d3-chart/layers/scatter-points';
import { installTouchInputTracking, isTouchCompatMouseEvent } from '@/lib/d3-chart/touch-input';
import { useStickyTooltip } from './useStickyTooltip';

import { overlayMarkerPosition } from '@/lib/d3-chart/overlay-x-marker';
import { canvasPointLayerOf } from '@/lib/d3-chart/layers/canvas-point-registry';
import type { ScatterDatum } from '@/lib/d3-chart/layers/canvas-points';
import { pinMark, setDotHovered, showPinRing } from '@/lib/d3-chart/pin-ring';
export type RulerType = 'vertical' | 'horizontal' | 'crosshair' | 'none';

export type RulerScale =
  | d3.ScaleBand<string>
  | d3.ScaleLinear<number, number, never>
  | d3.ScaleLogarithmic<number, number, never>;

export interface ChartTooltipConfig<TData> {
  rulerType: RulerType;

  generateTooltipContent: (data: TData, isPinned: boolean) => string;

  getRulerX?: (
    data: TData,
    xScale:
      | d3.ScaleBand<string>
      | d3.ScaleLinear<number, number, never>
      | d3.ScaleLogarithmic<number, number, never>,
  ) => number;

  getRulerY?: (
    data: TData,
    yScale:
      | d3.ScaleBand<string>
      | d3.ScaleLinear<number, number, never>
      | d3.ScaleLogarithmic<number, number, never>,
  ) => number;

  onHoverStart?: (selection: d3.Selection<any, TData, any, any>, data: TData) => void;

  onHoverEnd?: (selection: d3.Selection<any, TData, any, any>, data: TData) => void;

  shouldPinPoint?: (data: TData) => boolean;
  onPointClick?: (data: TData) => void;

  panel?: boolean;

  /** The marks are scatter points, whose hit circles overlap: the nearest centre takes the pointer. */
  nearestPoint?: boolean;
}

export interface ChartTooltipHandlers<TData> {
  pinnedPoint: TData | null;
  pinnedPointIsOverlay: boolean;
  pinnedPointRef: React.RefObject<TData | null>;
  pinTooltip: (data: TData, isOverlay?: boolean) => void;
  dismissTooltip: (clearPinnedPoint?: boolean) => void;
  isPinned: () => boolean;
  hideTooltipElements: (
    tooltipRef: React.RefObject<HTMLDivElement | null>,
    svgRef: React.RefObject<SVGSVGElement | null>,
  ) => void;

  createRulers: (
    group: d3.Selection<SVGGElement, unknown, null, undefined>,
    rulerType: RulerType,
    width: number,
    height: number,
    foregroundColor: string,
  ) => {
    rulerGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
    verticalRuler?: d3.Selection<SVGLineElement, unknown, null, undefined>;
    horizontalRuler?: d3.Selection<SVGLineElement, unknown, null, undefined>;
  };

  attachHandlers: (
    selection: d3.Selection<any, TData, any, any>,
    config: ChartTooltipConfig<TData>,
    containerElement: HTMLDivElement,
    tooltipElement: d3.Selection<any, unknown, any, any>,
    rulers: {
      rulerGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
      verticalRuler: d3.Selection<SVGLineElement, unknown, null, undefined>;
      horizontalRuler?: d3.Selection<SVGLineElement, unknown, null, undefined>;
    },
    zoomedScales: () => { xScale: RulerScale; yScale?: RulerScale },
  ) => void;
}

export function useChartTooltipHandlers<TData>(): ChartTooltipHandlers<TData> {
  const {
    pinnedPoint,
    pinnedPointRef,
    pinnedPointIsOverlay,
    pinTooltip,
    dismissTooltip,
    isPinned,
    hideTooltipElements,
  } = useStickyTooltip<TData>();

  const createRulers = useCallback(
    (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      rulerType: RulerType,
      width: number,
      height: number,
      foregroundColor: string,
    ) => {
      let rulerGroup = group.select<SVGGElement>('.ruler-group');
      if (rulerGroup.empty()) {
        rulerGroup = group.append('g').attr('class', 'ruler-group').style('pointer-events', 'none');
      }
      rulerGroup.style('display', 'none');

      let verticalRuler: d3.Selection<SVGLineElement, unknown, null, undefined> | undefined;

      if (rulerType !== 'horizontal' && rulerType !== 'none') {
        let vRuler = rulerGroup.select<SVGLineElement>('.vertical-ruler');
        if (vRuler.empty()) {
          vRuler = rulerGroup
            .append('line')
            .attr('class', 'vertical-ruler')
            .attr('stroke-width', 1)
            .attr('stroke-dasharray', '4 4')
            .attr('opacity', 0.8);
        }
        vRuler.attr('stroke', foregroundColor).attr('y1', 0).attr('y2', height);
        verticalRuler = vRuler;
      }

      let horizontalRuler: d3.Selection<SVGLineElement, unknown, null, undefined> | undefined;

      if (rulerType === 'crosshair' || rulerType === 'horizontal') {
        let hRuler = rulerGroup.select<SVGLineElement>('.horizontal-ruler');
        if (hRuler.empty()) {
          hRuler = rulerGroup
            .append('line')
            .attr('class', 'horizontal-ruler')
            .attr('stroke-width', 1)
            .attr('stroke-dasharray', '4 4')
            .attr('opacity', 0.8);
        }
        hRuler.attr('stroke', foregroundColor).attr('x1', 0).attr('x2', width);
        horizontalRuler = hRuler;
      }

      return { rulerGroup, verticalRuler, horizontalRuler };
    },
    [],
  );

  const attachHandlers = useCallback(
    (
      selection: d3.Selection<any, TData, any, any>,
      config: ChartTooltipConfig<TData>,
      containerElement: HTMLDivElement,
      tooltipElement: d3.Selection<any, unknown, any, any>,
      rulers: {
        rulerGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
        verticalRuler?: d3.Selection<SVGLineElement, unknown, null, undefined>;
        horizontalRuler?: d3.Selection<SVGLineElement, unknown, null, undefined>;
      },
      zoomedScales: () => { xScale: RulerScale; yScale?: RulerScale },
    ) => {
      const { rulerGroup, verticalRuler, horizontalRuler } = rulers;

      installTouchInputTracking();

      const showRulers = (datum: TData, markerPosition: { x: number; y: number } | null) => {
        const { xScale: currentXScale, yScale: currentYScale } = zoomedScales();

        if (verticalRuler || horizontalRuler) {
          rulerGroup.style('display', 'block');
        }
        if (verticalRuler && config.getRulerX) {
          const x = markerPosition?.x ?? config.getRulerX(datum, currentXScale);
          verticalRuler.attr('x1', x).attr('x2', x);
        }
        if (horizontalRuler && currentYScale && config.getRulerY) {
          const y = markerPosition?.y ?? config.getRulerY(datum, currentYScale);
          horizontalRuler.attr('y1', y).attr('y2', y);
        }
      };

      const canvasPoints = canvasPointLayerOf(selection.node());

      const hoverStart = (
        event: MouseEvent,
        target: d3.Selection<any, TData, any, any>,
        d: TData,
        markerPosition: { x: number; y: number } | null,
      ): boolean => {
        if (isPinned() && !config.panel) return false;
        if (isTouchCompatMouseEvent(event)) return false;
        if (config.onHoverStart) {
          config.onHoverStart(target, d);
        } else {
          target.attr('opacity', 0.8);
        }
        tooltipElement
          .style('opacity', 1)
          .style('display', 'block')
          .style('pointer-events', 'none')
          .html(config.generateTooltipContent(d, false));
        invalidateTooltipGeometry(tooltipElement.node());
        if (!isPinned()) showRulers(d, markerPosition);
        return true;
      };

      const hoverMove = (event: MouseEvent) => {
        if (isPinned() && !config.panel) return;
        if (isTouchCompatMouseEvent(event)) return;
        const geometry = getTooltipContainerGeometry(containerElement);
        const mx = event.clientX - geometry.bounds.left;
        const my = event.clientY - geometry.bounds.top;
        const pos = computeTooltipPosition(mx, my, tooltipElement, containerElement, 10, geometry);
        tooltipElement.style('left', `${pos.left}px`).style('top', `${pos.top}px`);
      };

      const hoverEnd = (target: d3.Selection<any, TData, any, any>, d: TData): boolean => {
        if (isPinned() && !config.panel) return false;
        if (config.onHoverEnd) {
          config.onHoverEnd(target, d);
        } else {
          target.attr('opacity', 1);
        }
        tooltipElement.style('opacity', 0).style('display', 'none');
        if (pinnedPointRef.current === d) setDotHovered(target.node(), true);
        if (!isPinned()) rulerGroup.style('display', 'none');
        return true;
      };

      const pointClick = (
        event: MouseEvent,
        d: TData,
        markerPosition: { x: number; y: number } | null,
        target: Element | null,
      ) => {
        event.stopPropagation();

        if (config.shouldPinPoint?.(d) === false) {
          config.onPointClick?.(d);
          return;
        }

        if (config.panel) {
          // The details panel closes from its own button, Escape or an empty-plot click. A second
          // click on the pinned point keeps it open rather than closing it with no visible cue.
          if (pinnedPointRef.current === d) return;
          tooltipElement.style('opacity', 0).style('display', 'none');
          rulerGroup.style('display', 'none');
          const { xScale: curX, yScale: curY } = zoomedScales();
          const x = markerPosition?.x ?? config.getRulerX?.(d, curX);
          const y = markerPosition?.y ?? (curY ? config.getRulerY?.(d, curY) : undefined);
          const host = rulerGroup.node()?.parentNode;
          if (host instanceof Element) {
            showPinRing(host, x, y);
            pinMark(
              host,
              () =>
                canvasPoints
                  ? canvasPoints.pin(d as unknown as ScatterDatum)
                  : setDotHovered(target, true),
              () => (canvasPoints ? canvasPoints.pin(null) : setDotHovered(target, false)),
            );
          }
          pinTooltip(d);
          config.onPointClick?.(d);
          return;
        }

        const geometry = getTooltipContainerGeometry(containerElement);
        const mx = event.clientX - geometry.bounds.left;
        const my = event.clientY - geometry.bounds.top;
        tooltipElement.html(config.generateTooltipContent(d, true));
        invalidateTooltipGeometry(tooltipElement.node());
        const pos = computeTooltipPosition(mx, my, tooltipElement, containerElement, 10, geometry);
        tooltipElement
          .style('left', `${pos.left}px`)
          .style('top', `${pos.top}px`)
          .style('opacity', 1)
          .style('display', 'block')
          .style('pointer-events', 'auto');
        showRulers(d, markerPosition);
        pinTooltip(d);
        config.onPointClick?.(d);
      };

      if (canvasPoints) {
        canvasPoints.listen({
          enter: (event, datum, position) =>
            hoverStart(event, selection, datum as unknown as TData, position),
          move: hoverMove,
          leave: (_event, datum) => hoverEnd(selection, datum as unknown as TData),
          click: (event, datum, position) =>
            pointClick(event, datum as unknown as TData, position, null),
        });
        return;
      }

      const nodes: Element[] = selection.nodes();
      const datumOf = (node: Element) => d3.select<Element, TData>(node).datum();
      /**
       * The mark the pointer belongs to. Close scatter points overlap and the browser reports the
       * one drawn last, so among them the nearest centre takes it, as on the canvas layer.
       */
      const pointAt = (event: MouseEvent, under: Element): Element => {
        if (!config.nearestPoint) return under;
        const [x, y] = d3.pointer(event, under.parentNode);
        return nodes[nearestPoint(nodes.map(overlayMarkerPosition), x, y)] ?? under;
      };
      let hovered: Element | null = null;
      const leave = () => {
        if (hovered) hoverEnd(d3.select(hovered), datumOf(hovered));
        hovered = null;
      };
      const enter = (event: MouseEvent, under: Element) => {
        const node = pointAt(event, under);
        if (node === hovered) return;
        leave();
        hovered = node;
        hoverStart(event, d3.select(node), datumOf(node), overlayMarkerPosition(node));
      };

      selection
        .on('mouseenter', function (event) {
          enter(event, this);
        })
        .on('mousemove', function (event) {
          enter(event, this);
          hoverMove(event);
        })
        .on('mouseleave', (event: MouseEvent) => {
          const left = event.currentTarget as Element;
          // A redraw rebinds these handlers mid-hover; the mark left still ends the hover it began.
          hovered ??= left;
          // Moving onto an overlapping mark is not leaving: that mark's mouseenter settles the hover.
          const next = event.relatedTarget;
          if (next instanceof Node && nodes.some((node) => node !== left && node.contains(next)))
            return;
          leave();
        })
        .on('click', function (event) {
          const node = pointAt(event, this);
          pointClick(event, datumOf(node), overlayMarkerPosition(node), node);
        });
    },
    [isPinned, pinTooltip, pinnedPointRef, dismissTooltip],
  );

  return {
    pinnedPoint,
    pinnedPointRef,
    pinnedPointIsOverlay,
    pinTooltip,
    dismissTooltip,
    isPinned,
    hideTooltipElements,
    createRulers,
    attachHandlers,
  };
}
