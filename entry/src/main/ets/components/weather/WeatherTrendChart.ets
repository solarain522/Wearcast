import { HourlyWeather } from '../../domain/models';

// Single-purpose chart: Canvas is owned by this component, so resizing and tab
// switches redraw without rebuilding the weather screen or touching forecasts.
// 0: temperature + precipitation (mm); 1: apparent / air temperature;
// 2: precipitation probability (%) + amount (mm); 3: wind + gust (m/s).
@Component
export struct WeatherTrendChart {
  @Prop @Watch('refreshChart') hours: HourlyWeather[] = [];
  @Prop @Watch('refreshChart') mode: number = 0;
  @Prop @Watch('refreshChart') focusIndex: number = 0;

  private readonly settings: RenderingContextSettings = new RenderingContextSettings(true);
  private readonly context: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private chartWidth: number = 320;
  private canvasReady: boolean = false;

  private refreshChart(): void {
    if (this.canvasReady) {
      this.drawChart();
    }
  }

  private primaryValue(hour: HourlyWeather): number | null {
    if (this.mode === 1) {
      return hour.apparentTemperatureC === undefined ? null : hour.apparentTemperatureC;
    }
    if (this.mode === 2) {
      return hour.precipitationProbability === null ? null : hour.precipitationProbability * 100;
    }
    if (this.mode === 3) {
      return hour.windSpeedMs;
    }
    return hour.temperatureC;
  }

  private secondaryValue(hour: HourlyWeather): number | null {
    if (this.mode === 1) {
      return hour.temperatureC;
    }
    if (this.mode === 3) {
      return hour.windGustMs === undefined ? null : hour.windGustMs;
    }
    return null;
  }

  private hasSecondary(): boolean {
    return this.mode === 1 || this.mode === 3;
  }

  private hasRainBars(): boolean {
    return this.mode === 0 || this.mode === 2;
  }

  private hasPrimaryData(): boolean {
    for (let i: number = 0; i < this.hours.length; i++) {
      if (this.primaryValue(this.hours[i]) !== null) { return true; }
    }
    return false;
  }

  private minValue(): number {
    if (this.mode === 2 || this.mode === 3) {
      return 0;
    }
    let found: boolean = false;
    let low: number = 0;
    for (let i: number = 0; i < this.hours.length; i++) {
      const a: number | null = this.primaryValue(this.hours[i]);
      const b: number | null = this.secondaryValue(this.hours[i]);
      if (a !== null && (!found || a < low)) { low = a; found = true; }
      if (b !== null && (!found || b < low)) { low = b; found = true; }
    }
    return found ? Math.floor(low - 2) : 0;
  }

  private maxValue(min: number): number {
    if (this.mode === 2) { return 100; }
    let max: number = min;
    for (let i: number = 0; i < this.hours.length; i++) {
      const a: number | null = this.primaryValue(this.hours[i]);
      const b: number | null = this.secondaryValue(this.hours[i]);
      if (a !== null && a > max) { max = a; }
      if (b !== null && b > max) { max = b; }
    }
    if (this.mode === 3) { return Math.max(4, Math.ceil(max + 2)); }
    return Math.max(min + 4, Math.ceil(max + 2));
  }

  private xFor(index: number, left: number, width: number): number {
    return left + (this.hours.length <= 1 ? 0 : index * width / (this.hours.length - 1));
  }

  private yFor(value: number, min: number, max: number, top: number, height: number): number {
    return top + (max - value) * height / (max - min);
  }

  // Actual temperature extremes for the 综合 tab (not the padded axis limits).
  private temperatureExtremes(): number[] {
    let low: number | null = null;
    let high: number | null = null;
    for (let i: number = 0; i < this.hours.length; i++) {
      const value: number | null = this.hours[i].temperatureC;
      if (value === null) { continue; }
      if (low === null || value < low) { low = value; }
      if (high === null || value > high) { high = value; }
    }
    if (low === null || high === null) { return []; }
    return low === high ? [high] : [high, low];
  }

  // Nulls are intentionally broken segments, never interpolated as zero or
  // joined across an unknown weather hour.
  private drawSeries(min: number, max: number, left: number, width: number,
    top: number, height: number, secondary: boolean): void {
    const ctx: CanvasRenderingContext2D = this.context;
    ctx.beginPath();
    ctx.strokeStyle = secondary ? '#C79A6D' : (this.mode === 2 ? '#416C80' : '#416C64');
    ctx.lineWidth = secondary ? 1.8 : 3.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (secondary) { ctx.setLineDash([5, 5]); }
    let drawing: boolean = false;
    for (let i: number = 0; i < this.hours.length; i++) {
      const v: number | null = secondary ? this.secondaryValue(this.hours[i]) : this.primaryValue(this.hours[i]);
      if (v === null) { drawing = false; continue; }
      const x: number = this.xFor(i, left, width);
      const y: number = this.yFor(v, min, max, top, height);
      if (drawing) { ctx.lineTo(x, y); } else { ctx.moveTo(x, y); drawing = true; }
    }
    ctx.stroke();
    if (secondary) { ctx.setLineDash([]); }
  }


  private drawChart(): void {
    const ctx: CanvasRenderingContext2D = this.context;
    const w: number = this.chartWidth;
    const h: number = 220;
    if (w < 100) { return; }
    ctx.clearRect(0, 0, w, h);
    if (!this.hasPrimaryData()) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#879390';
      ctx.font = '14vp sans-serif';
      ctx.fillText('该图层暂无有效逐小时数据', w / 2, 106);
      return;
    }
    const left: number = 52;
    const right: number = w - 16;
    const top: number = 20;
    const bottom: number = 182;
    const plotWidth: number = right - left;
    const plotHeight: number = bottom - top;
    const min: number = this.minValue();
    const max: number = this.maxValue(min);
    const extremes: number[] = this.mode === 0 ? this.temperatureExtremes() : [];

    ctx.font = '12vp sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#526A63';
    ctx.lineWidth = 1;
    for (let tick: number = 0; tick <= 4; tick++) {
      const y: number = top + (plotHeight * tick / 4);
      ctx.strokeStyle = '#E6ECE9';
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      const value: number = max - (max - min) * tick / 4;
      const label: string = this.mode === 2 ? Math.round(value) + '%' : Math.round(value).toString();
      // Avoid duplicate/overlapping numbers next to the extrema labels.
      let nearExtreme: boolean = false;
      for (let j: number = 0; j < extremes.length; j++) {
        const extremeY: number = this.yFor(extremes[j], min, max, top, plotHeight);
        if (Math.abs(y - extremeY) < 13) { nearExtreme = true; }
      }
      if (!nearExtreme) { ctx.fillText(label, left - 7, y + 4); }
    }

    // Draw guide lines behind the actual weather data.
    if (extremes.length > 0) {
      ctx.strokeStyle = '#A4BDB4';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 5]);
      for (let i: number = 0; i < extremes.length; i++) {
        const y: number = this.yFor(extremes[i], min, max, top, plotHeight);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = '#264F45';
      ctx.font = 'bold 15vp sans-serif';
      ctx.textAlign = 'right';
      for (let i: number = 0; i < extremes.length; i++) {
        const y: number = this.yFor(extremes[i], min, max, top, plotHeight);
        const label: string = (Math.round(extremes[i] * 10) / 10).toString() + '°';
        ctx.fillText(label, left - 7, y + 4);
      }
    }
    if (this.hours.length === 0) {
      ctx.textAlign = 'center';
      ctx.font = '14vp sans-serif';
      ctx.fillText('所选日期没有逐小时天气数据', w / 2, 108);
      return;
    }

    let maxRain: number = 0;
    if (this.hasRainBars()) {
      for (let i: number = 0; i < this.hours.length; i++) {
        const mm: number | null = this.hours[i].precipitationMm;
        if (mm !== null && mm > maxRain) {
          maxRain = mm;
        }
      }
      const barWidth: number = Math.max(3, Math.min(12, plotWidth / this.hours.length * 0.55));
      for (let i: number = 0; i < this.hours.length; i++) {
        const mm: number | null = this.hours[i].precipitationMm;
        if (mm === null || mm <= 0) { continue; }
        // Bars intentionally occupy at most 48% of the drawing height. Their
        // scale is independent of °C/%; the legend makes the units explicit.
        const rainHeight: number = (mm / Math.max(0.1, maxRain)) * plotHeight * 0.48;
        ctx.fillStyle = '#86B8D6';
        ctx.fillRect(this.xFor(i, left, plotWidth) - barWidth / 2, bottom - rainHeight,
          barWidth, rainHeight);
      }
    }

    this.drawSeries(min, max, left, plotWidth, top, plotHeight, false);
    if (this.hasSecondary()) {
      this.drawSeries(min, max, left, plotWidth, top, plotHeight, true);
    }

    const focus: number = Math.max(0, Math.min(this.focusIndex, this.hours.length - 1));
    const fx: number = this.xFor(focus, left, plotWidth);
    ctx.strokeStyle = '#A8B6AF';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(fx, top); ctx.lineTo(fx, bottom); ctx.stroke();
    ctx.setLineDash([]);
    const focusValue: number | null = this.primaryValue(this.hours[focus]);
    if (focusValue !== null) {
      const fy: number = this.yFor(focusValue, min, max, top, plotHeight);
      ctx.fillStyle = '#FFFEFA';
      ctx.beginPath(); ctx.arc(fx, fy, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = this.mode === 2 ? '#416C80' : '#416C64';
      ctx.lineWidth = 2.5; ctx.stroke();
    }



    ctx.textAlign = 'center';
    ctx.fillStyle = '#526A63';
    ctx.font = '12vp sans-serif';
    const count: number = w < 280 ? 3 : 5;
    for (let tick: number = 0; tick < count; tick++) {
      const index: number = Math.round(tick * (this.hours.length - 1) / (count - 1));
      ctx.fillText(this.hours[index].time.slice(11, 16), this.xFor(index, left, plotWidth), 208);
    }
  }

  build() {
    Canvas(this.context)
      .height(220)
      .width('100%')
      .onReady(() => {
        this.canvasReady = true;
        this.drawChart();
      })
      .onAreaChange((oldArea: Area, newArea: Area) => {
        const width: number = Number(newArea.width);
        if (width >= 100 && Math.abs(width - this.chartWidth) > 1) {
          this.chartWidth = width;
          if (this.canvasReady) { this.drawChart(); }
        }
      })
  }
}
