import { useState } from "react";
import ListadoGestion from "../../components/registros/ListadoGestion";
import { useAuth } from "../../context/useAuth";
import useDemoData, { demoActions } from "../../hooks/useDemoData";

export default function GestionProyectos() {
  const { user } = useAuth();
  const { proyectos, areas, zonas } = useDemoData();
  const [message, setMessage] = useState("");

  return <ListadoGestion
    kind="proyectos"
    records={proyectos}
    areas={areas}
    zonas={zonas}
    user={user}
    message={message}
    onSave={(draft, id) => demoActions.saveRecord("proyectos", user, draft, id)}
    onSaved={setMessage}
  />;
}
