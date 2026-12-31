// Only for the one-file demo: all portals in one page, chosen by the address.
import { mount } from "../shared/mount";
import { useDemoPortal } from "../shared/route";
import { OFFICES, type OfficeId } from "../data/types";
import { Directory } from "../portals/Directory";
import { OfficePortal } from "../portals/OfficePortal";
import { RegistrarPortal } from "../portals/RegistrarPortal";
import { StudentPortal } from "../portals/StudentPortal";

function Demo() {
  const portal = useDemoPortal();
  if (portal === "student") return <StudentPortal />;
  if (portal === "registrar") return <RegistrarPortal />;
  if (OFFICES.includes(portal as OfficeId)) return <OfficePortal key={portal} office={portal as OfficeId} />;
  return <Directory />;
}

mount(<Demo />);
