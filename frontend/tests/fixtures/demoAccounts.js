import { ROLES } from "../../src/config/permissions.js";

export const demoAccounts = [
  { id: "demo-admin", name: "Ana Administradora", email: "admin@sigat.example", password: "DemoAdmin2026!", role: ROLES.ADMIN, comunaId: null, comunaNombre: null },
  { id: "demo-funcionario", name: "Felipe Municipal", email: "funcionario@sigat.example", password: "DemoFuncionario2026!", role: ROLES.FUNCIONARIO, comunaId: "06301", comunaNombre: "San Fernando" },
  { id: "demo-consultor", name: "Camila Consultora", email: "consultor@sigat.example", password: "DemoConsultor2026!", role: ROLES.CONSULTOR, comunaId: null, comunaNombre: null },
];
