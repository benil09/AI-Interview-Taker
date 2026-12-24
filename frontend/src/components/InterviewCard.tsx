"use client";

import { useState } from "react";
import Link from "next/link";
import { Mic, ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { Interview } from "@/lib/api";

export function InterviewCard({ interview }: { interview: Interview }) {
  const [imgError, setImgError] = useState(false);
  const showImage = Boolean(interview.coverImage) && !imgError;

  return (
    <div className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm transition-all hover:border-primary/50 hover:shadow-md animate-in fade-in duration-300">
      <div>
        {/* Cover Image Banner */}
        <div className="relative h-36 w-full overflow-hidden bg-muted">
          {showImage ? (
            <img
              src={interview.coverImage}
              alt={`${interview.role} cover`}
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/15 via-secondary/20 to-muted">
              <Sparkles className="h-7 w-7 text-primary/40" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-card/90 via-card/20 to-transparent" />

          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
            <span className="inline-block rounded-md bg-background/85 backdrop-blur-sm border border-border/60 px-2.5 py-0.5 text-xs font-semibold text-foreground shadow-xs">
              {interview.level}
            </span>

            <span
              className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-sm shadow-xs ${
                interview.finalized
                  ? "bg-background/85 text-muted-foreground border border-border/60"
                  : "bg-primary/90 text-primary-foreground"
              }`}
            >
              {interview.finalized ? (
                <>
                  <CheckCircle2 className="h-3 w-3" />
                  Completed
                </>
              ) : (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground animate-pulse" />
                  Ready
                </>
              )}
            </span>
          </div>
        </div>

        <div className="p-5 pb-0">
          <h3 className="text-lg font-bold text-foreground group-hover:text-primary transition-colors">
            {interview.role}
          </h3>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {interview.techstack.slice(0, 4).map((tech, idx) => (
              <span
                key={idx}
                className="rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
              >
                {tech}
              </span>
            ))}
            {interview.techstack.length > 4 && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                +{interview.techstack.length - 4}
              </span>
            )}
          </div>

          <p className="mt-4 text-xs text-muted-foreground">
            {interview.questions?.length || 0} Questions • {interview.type || "Technical"} Focus
          </p>
        </div>
      </div>

      <div className="p-5 pt-4 mt-4 flex items-center gap-2 border-t border-border/60">
        <Link
          href={`/interviews/${interview.id}`}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground shadow-sm hover:opacity-90 active:scale-95 transition-all"
        >
          <Mic className="h-3.5 w-3.5" />
          <span>{interview.finalized ? "Retake" : "Start Session"}</span>
          <ArrowRight className="h-3 w-3" />
        </Link>

        <Link
          href={`/interviews/${interview.id}/feedback`}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted active:scale-95 transition-all"
          title="View Score & Feedback"
        >
          {/* <Award className="h-3.5 w-3.5 text-muted-foreground" /> */}
          <span className="hidden sm:inline">Results</span>
        </Link>
      </div>
    </div>
  );
}

