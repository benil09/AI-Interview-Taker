import { Request, Response } from "express";
import mongoose from "mongoose";
import InterviewModel from "../models/interview.model.js";
import Feedback from "../models/feedback.model.js";
import {
    buildTechBannerSvg,
    generateCoverImageBasedOnTechstack,
    generateInterviewQuestions,
} from "../services/llm.service.js";
import { connectDB } from "../config/db.js";


async function checkDbConnection(res: Response): Promise<boolean> {
    if ((mongoose.connection.readyState as number) === 1) {
        return true;
    }
    await connectDB();
    if ((mongoose.connection.readyState as number) === 1) {
        return true;
    }
    res.status(503).json({
        success: false,
        message: "Database is not connected. Whitelist your current IP address in MongoDB Atlas Network Access.",
    });
    return false;
}
export type CreateInterviewInput = {
    role: string;
    level: string;
    techstack: string;
    type: string;
    amount: number;
}



export async function toInterviewJSON(doc: {
    _id: { toString: () => string };
    role: string;
    level: string;
    techstack?: string[];
    techStack?: string[];
    type: string;
    finalized?: boolean;
    questions: string[];
    coverImage?: string | null;
    createdAt?: Date | string;
}) {
    return {
        id: doc._id.toString(),
        role: doc.role,
        level: doc.level,
        techstack: doc.techstack ?? doc.techStack ?? [],
        type: doc.type,
        finalized: doc.finalized,
        questions: doc.questions,
        coverImage: doc.coverImage ?? undefined,
        createdAt: doc.createdAt
            ? (doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt))
            : new Date().toISOString(),
    };
}


export async function createInterview(req: Request, res: Response) {
    if (!(await checkDbConnection(res))) return;
    try {
        const role = String(req.body.role || "").trim();
        const level = String(req.body.level || "Mid-level").trim();
        const type = String(req.body.type || "Technical").trim();
        const techstack = req.body.techstack;
        const amount = Number(req.body.amount) || 5;

        if (!role || !techstack) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields: role and techstack are required",
            });
        }

        const techstackArray = Array.isArray(techstack)
            ? techstack
            : typeof techstack === "string"
                ? techstack.split(",").map((tech) => tech.trim()).filter(Boolean)
                : [];

        if (techstackArray.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide at least one technology in techstack",
            });
        }

        const fallbackCoverImage = buildTechBannerSvg(techstackArray);

        const [questions, AiGeneratedCoverImage] = await Promise.all([
            generateInterviewQuestions({
                role,
                level,
                techstack: techstackArray.join(", "),
                type,
                amount,
            }),
            generateCoverImageBasedOnTechstack(techstackArray).catch((err) => {
                console.warn("Cover image generation failed, using fallback:", err);
                return fallbackCoverImage;
            }),
        ]);

        const interview = await InterviewModel.create({
            role,
            level,
            techstack: techstackArray,
            type,
            finalized: false,
            questions,
            coverImage: AiGeneratedCoverImage || fallbackCoverImage,
        });

        return res.status(201).json({
            success: true,
            message: "Interview created successfully",
            data: await toInterviewJSON(interview),
        })
    } catch (error) {
        console.error("Error creating interview:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to create interview",
        });
    }


}

export async function getInterview(req: Request, res: Response) {
    if (!(await checkDbConnection(res))) return;
    try {
        const interview = await InterviewModel.findById(req.params.id).lean();
        if (!interview) {
            return res.status(404).json({ message: "Interview not found with this id", success: false })
        }
        const hasFeedback = Boolean(await Feedback.exists({ interviewId: interview._id }));
        return res.status(200).json({
            success: true,
            data: await toInterviewJSON({ ...interview, finalized: hasFeedback }),
        });
    } catch (error) {
        console.error("Error getting interview:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to get interview",
        });
    }
}

export async function listInterview(_req: Request, res: Response) {
    if (!(await checkDbConnection(res))) return;
    try {
        const [interviews, feedbacks] = await Promise.all([
            InterviewModel.find().sort({ createdAt: -1 }).lean(),
            Feedback.find({}, { interviewId: 1 }).lean(),
        ]);
        const feedbackInterviewIds = new Set(
            feedbacks.map((fb: any) => fb.interviewId?.toString()).filter(Boolean)
        );
        return res.status(200).json({
            success: true,
            data: await Promise.all(
                interviews.map(async (interview: any) =>
                    await toInterviewJSON({
                        ...interview,
                        finalized: feedbackInterviewIds.has(interview._id.toString()),
                    })
                )
            ),
        });
    } catch (error) {
        console.error("Error listing interviews:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to list interviews",
        });
    }
}

export async function updateInterview(req: Request, res: Response) {
    if (!(await checkDbConnection(res))) return;
    try {
        const data = req.body as Partial<CreateInterviewInput>
        const interview = await InterviewModel.findByIdAndUpdate(req.params.id, data, { new: true }).lean();
        if (!interview) {
            return res.status(404).json({ message: "Interview not found with this id", success: false })
        }
        return res.status(200).json({ success: true, data: await toInterviewJSON(interview) })
    } catch (error) {
        console.error("Error updating interview:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to update interview",
        });
    }
}

export async function endInterview(req: Request, res: Response) {
    if (!(await checkDbConnection(res))) return;
    try {
        const interview = await InterviewModel.findById(req.params.id);
        if (!interview) {
            return res.status(404).json({ message: "Interview not found with this id", success: false })
        }
        interview.finalized = true;
        await interview.save();
        return res.status(200).json({ success: true, data: await toInterviewJSON(interview) })
    } catch (error) {
        console.error("Error ending interview:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to end interview",
        });
    }
}


