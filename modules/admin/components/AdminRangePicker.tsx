"use client";

import RangePicker from "@/components/ui/RangePicker";
import { useDateRange } from "@/lib/hooks/useDateRange";

export default function AdminRangePicker() {
  const [range, setRange] = useDateRange();
  return <RangePicker value={range} onChange={setRange} />;
}
