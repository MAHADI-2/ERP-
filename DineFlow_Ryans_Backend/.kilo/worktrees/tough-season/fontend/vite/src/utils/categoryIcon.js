import {
  Laptop,
  Cpu,
  MemoryStick,
  CircuitBoard,
  HardDrive,
  PcCase,
  Battery,
  Plug,
  Server,
  Monitor,
  Tv,
  Tablet,
  Watch,
  Smartphone,
  Gamepad2,
  Headphones,
  Speaker,
  Mic,
  Webcam,
  Cctv,
  Drone,
  Camera,
  Projector,
  Printer,
  ScanLine,
  Router,
  Network,
  Satellite,
  Shield,
  Phone,
  Keyboard,
  Mouse,
  Code,
  Calculator,
  Banknote,
  AirVent,
  Refrigerator,
  WashingMachine,
  Microwave,
  Fan,
  Lightbulb,
  Glasses,
  Briefcase,
  Cable,
  Package,
} from "lucide-react";

// Icons that render poorly with a fill (thin line icons) -> fill="none".
const NO_FILL = new Set(["Cable", "Network", "Cctv", "ScanLine"]);

// Ordered rules: FIRST matching regex wins. Order matters (specific before general).
const RULES = [
  [/laptop|notebook|macbook/, "Laptop"],
  [/processor|\bcpu\b/, "Cpu"],
  [/graphics|\bgpu\b|video card/, "MemoryStick"],
  [/motherboard|circuit/, "CircuitBoard"],
  [/\bram\b|memory/, "MemoryStick"],
  [/\bssd\b|\bhdd\b|hard disk|storage|pen ?drive|\busb\b|card reader/, "HardDrive"],
  [/casing|\bcase\b|cabinet/, "PcCase"],
  [/power supply|\bpsu\b|\bups\b|power station|battery|power bank|\bups\b/, "Battery"],
  [/charger|adapter|plug/, "Plug"],
  [/server|rack/, "Server"],
  [/desktop|all in one|\bpc\b|workstation/, "Monitor"],
  [/monitor|display|signage|panel|kiosk/, "Monitor"],
  [/smart tv|television|\btv\b/, "Tv"],
  [/tablet|\bipad\b/, "Tablet"],
  [/smart ?watch|watch|tracker|neckband/, "Watch"],
  [/headphone|headset|earphone|earbud|airpod/, "Headphones"],
  [/microphone|\bmic\b|voice recorder/, "Mic"],
  [/telephone|landline|fax/, "Phone"],
  [/mobile|phone|smartphone/, "Smartphone"],
  [/gaming|game|console/, "Gamepad2"],
  [/joystick|controller/, "Gamepad2"],
  [/speaker|soundbar|sound|audio|amplifier/, "Speaker"],
  [/webcam|video conferenc/, "Webcam"],
  [/cctv|security camera|\bnvr\b|\bdvr\b/, "Cctv"],
  [/drone/, "Drone"],
  [/camera|dslr|mirrorless|lens/, "Camera"],
  [/projector|presenter/, "Projector"],
  [/satellite|starlink/, "Satellite"],
  [/printer|toner|ink/, "Printer"],
  [/scanner/, "ScanLine"],
  [/router|wifi|wi-fi|access point|modem|range extender/, "Router"],
  [/network|switch|lan|cable|ethernet|\bolt\b|\bonu\b/, "Network"],
  [/satellite|starlink/, "Satellite"],
  [/security|lock|alarm|safe|vault|locker|fingerprint|door ?bell|intercom/, "Shield"],
  [/keyboard/, "Keyboard"],
  [/mouse|mice/, "Mouse"],
  [/software|windows|office 365|antivirus|license|\bos\b/, "Code"],
  [/calculator/, "Calculator"],
  [/money counting|cash|\bpos\b|barcode|weighing|receipt/, "Banknote"],
  [/air condition|\bac\b|air cooler|aircon/, "AirVent"],
  [/refrigerator|fridge|freezer/, "Refrigerator"],
  [/washing/, "WashingMachine"],
  [/microwave|oven|toaster|cooker|kettle|blender|rice|induction|grill|air fryer/, "Microwave"],
  [/fan|cooler|cooling|thermal|heater|geyser/, "Fan"],
  [/light|lamp|led|bulb/, "Lightbulb"],
  [/glass|vr\b|smart glass/, "Glasses"],
  [/shredder|laminating|binding|paper|stationery|office/, "Briefcase"],
  [/cable|connector|adapter|converter/, "Cable"],
  [/accessor|bag|stand|cover|holder/, "Package"],
];

const ICON_MAP = {
  Laptop,
  Cpu,
  MemoryStick,
  CircuitBoard,
  HardDrive,
  PcCase,
  Battery,
  Plug,
  Server,
  Monitor,
  Tv,
  Tablet,
  Watch,
  Smartphone,
  Gamepad2,
  Headphones,
  Speaker,
  Mic,
  Webcam,
  Cctv,
  Drone,
  Camera,
  Projector,
  Printer,
  ScanLine,
  Router,
  Network,
  Satellite,
  Shield,
  Phone,
  Keyboard,
  Mouse,
  Code,
  Calculator,
  Banknote,
  AirVent,
  Refrigerator,
  WashingMachine,
  Microwave,
  Fan,
  Lightbulb,
  Glasses,
  Briefcase,
  Cable,
  Package,
};

const DEFAULT_ICON = Package;

/**
 * Returns the lucide-react icon NAME (string) for the given category { name, slug }.
 * Falls back to "Package" when nothing matches.
 */
export function getCategoryIconName(category) {
  if (!category) return "Package";
  const text = `${category.name || ""} ${category.slug || ""}`
    .toLowerCase()
    .replace(/-/g, " ");

  for (const [re, iconName] of RULES) {
    if (re.test(text)) {
      return iconName;
    }
  }
  return "Package";
}

/**
 * Returns a lucide-react Icon COMPONENT for the given category { name, slug }.
 * Falls back to Package when nothing matches.
 */
export function getCategoryIcon(category) {
  return ICON_MAP[getCategoryIconName(category)] || DEFAULT_ICON;
}

export function shouldSkipFill(iconName) {
  return NO_FILL.has(iconName);
}
