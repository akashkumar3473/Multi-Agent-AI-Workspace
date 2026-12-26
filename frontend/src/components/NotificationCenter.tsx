import { useState } from "react";
import { LuCheck, LuChevronDown, LuCircleAlert, LuClock3, LuHistory } from "react-icons/lu";
import type { Notice } from "../services/projects";
import "./insights.css";

const noticeIcons = { success: LuCheck, error: LuCircleAlert, info: LuClock3 };
const initialRows = 5;

export default function NotificationCenter({ events }: { events: Notice[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="insight-card insight-activity" aria-label="Recent activity">
      <div className="insight-heading">
        <h2><LuHistory />Recent activity</h2>
        <span>This session</span>
      </div>
      {events.length === 0 ? <p>Project updates from this session will appear here.</p> : (
        <ol>
          {(expanded ? events : events.slice(0, initialRows)).map(event => {
            const Icon = noticeIcons[event.type];
            return (
              <li key={event.id} data-type={event.type}>
                <span><Icon aria-label={event.type} role="img" /></span>
                <p>{event.message}</p>
                <time>{event.time}</time>
              </li>
            );
          })}
        </ol>
      )}
      {events.length > initialRows && (
        <button className="insight-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer updates" : "Show all " + events.length + " updates"}<LuChevronDown />
        </button>
      )}
    </section>
  );
}
