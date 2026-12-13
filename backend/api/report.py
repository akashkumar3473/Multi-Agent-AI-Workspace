import io
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, Response
from models.agent_output import AgentOutput
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from routes.agent_outputs import get_project_outputs

router = APIRouter(prefix="/report", tags=["Report"])


@router.get("/{project_id}")
def generate_report(
    project_id: int,
    outputs: list[AgentOutput] = Depends(get_project_outputs),
):
    buffer = io.BytesIO()
    styles = getSampleStyleSheet()
    content = [Paragraph(f"Project Report #{project_id}", styles["Title"]), Spacer(1, 20)]
    for output in outputs:
        # ReportLab accepts markup. Treat both the agent label and response as plain text.
        heading = escape(output.agent_name or "Agent")
        content.append(Paragraph(heading, styles["Heading2"]))
        for line in (output.output or "").splitlines():
            content.append(Paragraph(escape(line), styles["BodyText"]) if line else Spacer(1, 8))
        content.append(Spacer(1, 15))

    SimpleDocTemplate(buffer).build(content)
    return Response(
        buffer.getvalue(),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="project_{project_id}.pdf"',
            "Cache-Control": "private, no-store",
        },
    )
