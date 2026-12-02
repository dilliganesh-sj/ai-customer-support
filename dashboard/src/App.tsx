import { useState } from "react"
import { isLoggedIn } from "@/lib/api"
import { LoginPage } from "@/pages/login"
import AppLayout from "./AppLayout"

export default function App() {
  const [loggedIn, setLoggedIn] = useState(isLoggedIn())

  if (!loggedIn) {
    return <LoginPage onLogin={() => setLoggedIn(true)} />
  }

  return <AppLayout setLoggedIn={setLoggedIn} />
}
