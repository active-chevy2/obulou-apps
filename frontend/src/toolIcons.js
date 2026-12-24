import LinkRounded from "@mui/icons-material/LinkRounded";
import ShieldRounded from "@mui/icons-material/ShieldRounded";
import QrCode2Rounded from "@mui/icons-material/QrCode2Rounded";
import MemoryRounded from "@mui/icons-material/MemoryRounded";
import FolderZipRounded from "@mui/icons-material/FolderZipRounded";
import toolsMeta from "./tools-meta.json";

const ICONS = {
  Link: LinkRounded,
  Shield: ShieldRounded,
  QrCode2: QrCode2Rounded,
  Memory: MemoryRounded,
  FolderZip: FolderZipRounded,
};

export const TOOLS = toolsMeta.map((tool) => ({ ...tool, Icon: ICONS[tool.icon] }));

export const findTool = (pathname) =>
  TOOLS.find((t) => pathname === t.route || pathname.startsWith(`${t.route}/`));
