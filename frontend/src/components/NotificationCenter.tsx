import { LuCheck, LuCircleAlert, LuDot } from "react-icons/lu";
import type { Notice } from "../services/projects";

export default function NotificationCenter({ events }: { events: Notice[] }) {
  return (
    <section className="activity">
      <h2>Recent activity</h2>
      {events.length === 0 && <p>Project updates from this session will appear here.</p>}
      <ol>
        {events.map((event) => (
          <li key={event.id} className={event.type}>
            {event.type === "error" ? (
              <LuCircleAlert />
            ) : event.type === "success" ? (
              <LuCheck />
            ) : (
              <LuDot />
            )}
            <span>{event.message}</span>
            <time>{event.time}</time>
          </li>
        ))}
      </ol>
    </section>
  );
}
