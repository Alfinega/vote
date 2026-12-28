import { redirect } from 'next/navigation'
// Students type the short address from their slip. Staff go to /admin.
export default function Home() { redirect('/vote') }
