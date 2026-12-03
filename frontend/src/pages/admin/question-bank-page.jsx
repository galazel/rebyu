import React, { useEffect, useMemo, useRef, useState } from "react";

import { DocumentProvenanceFields } from "@/components/certifications/document-provenance-fields.jsx";
import { EMPTY_PROVENANCE, documentsProvenanceProblem, provenanceProblem, toProvenancePayload } from "@/lib/document-provenance.js";
import {
    AlertCircle,
    BookOpen,
    CheckCheck,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    Code2,
    Eye,
    FileArchive,
    FileIcon,
    FileQuestion,
    FileSpreadsheet,
    FileText,
    Headphones,
    Image,
    ListChecks,
    SquarePen,
    Maximize,
    Pencil,
    Plus,
    Search,
    Sparkles,
    Trash2,
    UploadCloud,
    UploadIcon,
    Video,
    Workflow,
    XIcon,
    SquareRadical,
} from "@/components/icons";
import { MathLines } from "@/components/certifications/math.jsx";

import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatBytes, useFileUpload } from "@/hooks/use-file-upload";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useQuery } from "@tanstack/react-query";
import { LessonPicker } from "@/components/question-bank/lesson-picker.jsx";

import { getAllCertifications } from "../../services/certificationService.js";
import { getExamById } from "../../services/assessmentService.js";
import { getFileViewUrl, uploadQuestionImage } from "../../services/fileService.js";
import { choicesCanShuffle } from "@/lib/choice-shuffle.js";
import DiagramArea from "../../components/challenges/diagram-area.jsx";
import BigDialog from "../../components/commons/dialog.jsx";
import AiGenerationProgress from "../../components/commons/ai-generation-progress.jsx";
import { extractDiagramData } from "../../utils/diagram-graph.js";
import {
    DEFAULT_GENERATION_TARGET,
    deleteQuestion,
    generateQuestionsFromFiles,
    getQuestions,
    getTextQuestionConfigByQuestion,
    saveChoices,
    saveDiagramQuestion,
    saveProgrammingQuestion,
    saveQuestion,
    saveTextQuestion,
    updateQuestion,
} from "../../services/questionService.js";

function getBackendErrorMessage(error, fallbackMessage) {
    const responseData = error?.response?.data;
    const status = error?.response?.status;

    if (status === 429) {
        return (
            responseData?.message ||
            "The AI provider is temporarily rate limiting question generation. Please wait a minute and try again."
        );
    }

    return (
        (typeof responseData === "string" && responseData) ||
        responseData?.message ||
        error?.message ||
        fallbackMessage
    );
}

const ALLOWED_IMAGE_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
];

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

const ALL_FILTER_VALUE = "all";

const PAGE_SIZE = 10;

const questionTypeLabels = {
    MCQ: "Multiple Choice",
    MULTIPLE_ANSWER: "Multiple Answer",
    SHORT_ANSWER: "Short Answer",
    FILL_IN_BLANK: "Fill in the Blanks",
    DESCRIPTIVE: "Descriptive",
    PROBLEM_SOLVING: "Problem Solving",
    CRITICAL_THINKING: "Critical Thinking",
    PROGRAMMING: "Programming",
    DIAGRAM: "Diagram",
};

const QUESTION_TYPE_FILTER_MATCHES = {
    CRITICAL_THINKING: ["CRITICAL_THINKING", "PROGRAMMING", "DIAGRAM"],
    PROGRAMMING: ["PROGRAMMING"],
    DIAGRAM: ["DIAGRAM"],
};

function workspaceKindOf(question) {
    return question?.questionType === "CRITICAL_THINKING"
        ? question.criticalThinkingType ?? question.questionType
        : question?.questionType ?? null;
}

function matchesQuestionTypeFilter(question, filterValue) {
    if (filterValue === ALL_FILTER_VALUE) return true;
    const questionType = typeof question === "string" ? question : question?.questionType;

    if (filterValue === "PROGRAMMING" || filterValue === "DIAGRAM") {
        return workspaceKindOf(typeof question === "string" ? null : question) === filterValue
            || questionType === filterValue;
    }

    const accepted = QUESTION_TYPE_FILTER_MATCHES[filterValue] ?? [filterValue];
    return accepted.includes(questionType);
}

const difficultyLabels = {
    easy: "Easy",
    average: "Average",
    hard: "Hard",
};

const diagramTypeOptions = [
    {
        value: "ACTIVITY_DIAGRAM",
        label: "Activity Diagram",
        description: "Process flow with actions, decisions, start, and end nodes.",
    },
    {
        value: "UML_CLASS",
        label: "Class Diagram",
        description: "Classes, attributes, methods, inheritance, and relationships.",
    },
    {
        value: "UML_COMPONENT",
        label: "Component Diagram",
        description: "System components, interfaces, dependencies, and services.",
    },
    {
        value: "ERD",
        label: "ER Diagram",
        description: "Entities, attributes, primary keys, foreign keys, and relationships.",
    },
    {
        value: "FLOWCHART",
        label: "Flowchart",
        description: "Algorithm or business-process steps with decisions and outputs.",
    },
    {
        value: "SEQUENCE_DIAGRAM",
        label: "Sequence Diagram",
        description: "Actors, objects, lifelines, and message order over time.",
    },
    {
        value: "UI_DESIGN",
        label: "UI Design",
        description: "Screen layout, wireframe, prototype, or interface structure.",
    },
    {
        value: "USE_CASE",
        label: "Use Case Diagram",
        description: "Actors, use cases, system boundary, includes, and extends.",
    },
];

const diagramTypeLabels = Object.fromEntries(
    diagramTypeOptions.map((diagramType) => [diagramType.value, diagramType.label]),
);

const diagramTypeDescriptions = Object.fromEntries(
    diagramTypeOptions.map((diagramType) => [
        diagramType.value,
        diagramType.description,
    ]),
);

function getDiagramTypeLabel(value) {
    return diagramTypeLabels[value] ?? "Diagram";
}

function getDiagramTypeDescription(value) {
    return diagramTypeDescriptions[value] ?? "Create the correct reference diagram.";
}

const questionTypes = [
    {
        id: "MCQ",
        title: "Multiple Choice",
        description: "Choose from answer options",
        icon: ListChecks,
        component: MultipleChoices,
        data: {
            questionType: "MCQ",
            question: "",
            image: null,
            choices: [
                {
                    choiceText: "",
                    image: null,
                    explanation: "",
                    isCorrect: false,
                },
                {
                    choiceText: "",
                    image: null,
                    explanation: "",
                    isCorrect: false,
                },
                {
                    choiceText: "",
                    image: null,
                    explanation: "",
                    isCorrect: false,
                },
                {
                    choiceText: "",
                    image: null,
                    explanation: "",
                    isCorrect: false,
                },
            ],
            correctChoiceIndex: null,
            difficulty: "average",
        },
    },
    {
        id: "MULTIPLE_ANSWER",
        title: "Multiple Answer",
        description: "Several right options; the learner ticks all of them",
        icon: CheckCheck,
        component: MultipleAnswers,
        data: {
            questionType: "MULTIPLE_ANSWER",
            question: "",
            image: null,
            choices: Array.from({ length: 5 }, () => ({
                choiceText: "",
                image: null,
                explanation: "",
                isCorrect: false,
            })),
            correctChoiceIndex: null,
            difficulty: "average",
        },
    },
    {
        id: "SHORT_ANSWER",
        title: "Short Answer",
        description: "Brief text response",
        icon: FileText,
        component: ShortAnswer,
        data: {
            questionType: "SHORT_ANSWER",
            question: "",
            image: null,
            correctAnswer: "",
            checkingMethod: "EXACT_MATCH",
            difficulty: "average",
        },
    },
    {
        id: "FILL_IN_BLANK",
        title: "Fill in the Blanks",
        description: "A passage with its key terms blanked, answered from a candidate list",
        icon: SquarePen,
        component: FillInTheBlanks,
        data: {
            questionType: "SHORT_ANSWER",
            question: "",
            image: null,
            blanks: [
                { term: "", variations: "" },
                { term: "", variations: "" },
            ],
            distractors: "",
            showCandidates: true,
            difficulty: "average",
        },
    },
    {
        id: "DESCRIPTIVE",
        title: "Descriptive",
        description: "Written explanation or rubric-based answer",
        icon: FileQuestion,
        component: Descriptive,
        data: {
            questionType: "DESCRIPTIVE",
            question: "",
            image: null,
            rubricBasedAnswer: "",
            checkingMethod: "AI_SEMANTIC",
            difficulty: "average",
        },
    },
    {
        id: "PROBLEM_SOLVING",
        title: "Problem Solving",
        description: "Worked calculation, graded on the mathematics",
        icon: SquareRadical,
        component: ProblemSolving,
        data: {
            questionType: "PROBLEM_SOLVING",
            question: "",
            image: null,
            rubricBasedAnswer: "",
            checkingMethod: "AI_SEMANTIC",
            difficulty: "average",
        },
    },
    {
        id: "PROGRAMMING",
        title: "Programming",
        description: "Code-based problem",
        icon: Code2,
        component: Programming,
        data: {
            questionType: "CRITICAL_THINKING",
            criticalThinkingType: "PROGRAMMING",
            question: "",
            image: null,
            starterCode: "",
            expectedOutput: "",
            subQuestions: [],
            difficulty: "average",
        },
    },
    {
        id: "DIAGRAM",
        title: "Diagram",
        description: "Activity, class, component, ERD, flowchart, sequence, UI, or use case problem",
        icon: Workflow,
        component: Diagram,
        data: {
            questionType: "CRITICAL_THINKING",
            criticalThinkingType: "DIAGRAM",
            question: "",
            image: null,

            diagramType: "ERD",
            instructions: "",

            referenceDiagramXml: "",






            referenceDiagramNodes: [],
            referenceDiagramEdges: [],

            subQuestions: [],
            difficulty: "average",
        },
    },
];

function createLocalId() {
    if (
        typeof crypto !== "undefined" &&
        typeof crypto.randomUUID === "function"
    ) {
        return crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getQuestionFieldName(questionKey, fieldName) {
    return `questions[${questionKey}].${fieldName}`;
}

function cloneQuestionData(data) {
    if (typeof structuredClone === "function") {
        return structuredClone(data);
    }

    return JSON.parse(JSON.stringify(data));
}

function scheduleIdleWork(callback, timeout = 500) {
    if (
        typeof window !== "undefined" &&
        typeof window.requestIdleCallback === "function"
    ) {
        return {
            type: "idle",
            id: window.requestIdleCallback(callback, { timeout }),
        };
    }

    return {
        type: "timeout",
        id: window.setTimeout(callback, timeout),
    };
}

function cancelIdleWork(task) {
    if (!task) {
        return;
    }

    if (
        task.type === "idle" &&
        typeof window !== "undefined" &&
        typeof window.cancelIdleCallback === "function"
    ) {
        window.cancelIdleCallback(task.id);
        return;
    }

    clearTimeout(task.id);
}

function isBlank(value) {
    return typeof value !== "string" || value.trim() === "";
}

function updateDataAtPath(data, path, value) {
    const parts = path.split(".");

    function update(currentValue, index) {
        const key = parts[index];
        const isLastPart = index === parts.length - 1;

        const copy = Array.isArray(currentValue)
            ? [...currentValue]
            : { ...currentValue };

        if (isLastPart) {
            copy[key] = value;
            return copy;
        }

        const nextKey = parts[index + 1];

        const defaultNextValue = /^\d+$/.test(nextKey) ? [] : {};

        copy[key] = update(currentValue?.[key] ?? defaultNextValue, index + 1);

        return copy;
    }

    return update(data, 0);
}

async function withUploadedImages(data) {
    const next = { ...data };
    if (data.image) {
        next.imageKey = await uploadQuestionImage(data.image);
    }
    if (Array.isArray(data.choices)) {
        next.choices = await Promise.all(
            data.choices.map(async (choice) =>
                choice.image
                    ? { ...choice, imageKey: await uploadQuestionImage(choice.image) }
                    : choice,
            ),
        );
    }
    return next;
}

function validateOptionalImage(file, label) {
    if (!file) {
        return "";
    }

    if (typeof File !== "undefined" && !(file instanceof File)) {
        return `${label} is invalid. Please choose the image again.`;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        return `${label} must be a JPG, PNG, WebP, or GIF file.`;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
        return `${label} must be 5 MB or smaller.`;
    }

    return "";
}

function hasSavedDiagram(xml) {
    return typeof xml === "string" && xml.trim().length > 0;
}

function validateSubQuestions(data, errors) {
    const subQuestions = data.subQuestions ?? [];

    subQuestions.forEach((subQuestion, index) => {
        if (isBlank(subQuestion.question)) {
            errors[`subQuestions.${index}.question`] =
                `Sub-question ${index + 1} needs a question.`;
        }

        if (isBlank(subQuestion.correctAnswer)) {
            errors[`subQuestions.${index}.correctAnswer`] =
                `Sub-question ${index + 1} needs an expected answer.`;
        }
    });
}

function validateQuestionData(typeId, data) {
    const errors = {};

    if (isBlank(data.question)) {
        errors.question = "Question prompt is required.";
    }

    const questionImageError = validateOptionalImage(
        data.image,
        "Question image",
    );

    if (questionImageError) {
        errors.image = questionImageError;
    }

    if (typeId === "MCQ" || typeId === "MULTIPLE_ANSWER") {
        const choices = data.choices ?? [];

        if (choices.length < 2) {
            errors.choices = "Add at least two answer choices.";
        }

        choices.forEach((choice, index) => {
            const letter = String.fromCharCode(65 + index);

            if (isBlank(choice.choiceText) && !choice.image && !choice.imageKey) {
                errors[`choices.${index}.choiceText`] = `Choice ${letter} is required.`;
            }

            const choiceImageError = validateOptionalImage(
                choice.image,
                `Choice ${letter} image`,
            );

            if (choiceImageError) {
                errors[`choices.${index}.image`] = choiceImageError;
            }
        });

        if (typeId === "MULTIPLE_ANSWER") {
            const correctCount = choices.filter((choice) => choice.isCorrect).length;
            if (correctCount < 2) {
                errors.correctChoiceIndex =
                    "Tick at least two correct choices. With only one, use Multiple Choice.";
            } else if (correctCount === choices.length) {
                errors.correctChoiceIndex = "Leave at least one choice unticked as a wrong answer.";
            }
        } else if (
            data.correctChoiceIndex === null ||
            data.correctChoiceIndex === undefined
        ) {
            errors.correctChoiceIndex = "Select which answer choice is correct.";
        }
    }

    if (typeId === "FILL_IN_BLANK") {
        const blanks = data.blanks ?? [];
        if (blanks.length === 0) {
            errors.blanks = "Add at least one blank.";
        }
        blanks.forEach((blank, index) => {
            const label = blankLabel(index);
            if (isBlank(blank.term)) {
                errors[`blanks.${index}.term`] = `Blank ${label} needs its correct term.`;
            }
            if (!isBlank(data.question) && !data.question.includes(label)) {
                errors[`blanks.${index}.marker`] =
                    `Put ${label} in the passage where this term goes.`;
            }
        });
        const terms = blanks.map((blank) => (blank.term ?? "").trim().toLowerCase()).filter(Boolean);
        if (new Set(terms).size !== terms.length) {
            errors.blanks = "Each blank needs a different term, or learners cannot tell them apart.";
        }
    }

    if (typeId === "SHORT_ANSWER" && isBlank(data.correctAnswer)) {
        errors.correctAnswer = "Correct answer is required.";
    }

    if (typeId === "DESCRIPTIVE" && isBlank(data.rubricBasedAnswer)) {
        errors.rubricBasedAnswer = "Model answer or rubric is required.";
    }

    if (typeId === "PROBLEM_SOLVING" && isBlank(data.rubricBasedAnswer)) {
        errors.rubricBasedAnswer = "Worked solution is required.";
    }

    if (typeId === "PROGRAMMING") {
        if (isBlank(data.expectedOutput)) {
            errors.expectedOutput = "Expected output is required.";
        }

        validateSubQuestions(data, errors);
    }

    if (typeId === "DIAGRAM") {
        const labeledNodes =
            data.referenceDiagramNodes?.filter((node) => node.labelKey) ?? [];

        if (
            !hasSavedDiagram(data.referenceDiagramXml) ||
            labeledNodes.length === 0
        ) {
            errors.referenceDiagramXml =
                "Create a reference diagram with at least one labeled node.";
        }

        validateSubQuestions(data, errors);
    }

    return errors;
}

function FieldError({ message }) {
    if (!message) {
        return null;
    }

    return (
        <p className="flex items-start gap-1.5 text-xs leading-5 text-destructive">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{message}</span>
        </p>
    );
}

function ImageUpload({
                         id,
                         name,
                         label = "Image",
                         description = "Upload a JPG, PNG, WebP, or GIF image.",
                         file,
                         onFileChange,
                         error,
                     }) {
    const [inputKey, setInputKey] = useState(0);

    function clearImage() {
        onFileChange?.(null);
        setInputKey((currentKey) => currentKey + 1);
    }

    return (
        <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor={id} className="text-xs font-medium">
                    {label}
                    <span className="ml-1 font-normal text-muted-foreground">
            (Optional)
          </span>
                </Label>

                {file?.name && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={clearImage}
                        className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                        Remove
                    </Button>
                )}
            </div>

            <Input
                key={inputKey}
                id={id}
                name={name}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                aria-invalid={Boolean(error)}
                onChange={(event) => {
                    onFileChange?.(event.target.files?.[0] ?? null);
                }}
                className={`h-9 cursor-pointer text-xs file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted/80 ${
                    error ? "border-destructive focus-visible:ring-destructive" : ""
                }`}
            />

            {file?.name ? (
                <p className="truncate text-xs text-muted-foreground">
                    Selected: {file.name}
                </p>
            ) : (
                <p className="text-xs text-muted-foreground">{description}</p>
            )}

            <FieldError message={error} />
        </div>
    );
}

function CompactQuestionCard({
                                 type,
                                 title,
                                 questionNumber,
                                 onRemove,
                                 errors = {},
                                 children,
                             }) {
    const errorCount = Object.keys(errors).length;
    const hasErrors = errorCount > 0;

    return (
        <Card
            data-question-invalid={hasErrors ? "true" : undefined}
            className={`overflow-hidden shadow-sm ${
                hasErrors ? "border-destructive/70" : ""
            }`}
        >
            <CardContent className="space-y-4 p-4">
                <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border pb-3">
          <span className="shrink-0 text-xs font-semibold text-muted-foreground">
            {questionNumber}.
          </span>

                    <span className="max-w-full break-words rounded-md bg-muted px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {type}
          </span>

                    <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                        {title}
                    </p>

                    {hasErrors && (
                        <span className="hidden shrink-0 items-center gap-1 rounded-md bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive sm:flex">
              <AlertCircle className="h-3.5 w-3.5" />
                            {errorCount} issue{errorCount === 1 ? "" : "s"}
            </span>
                    )}

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={onRemove}
                        aria-label="Remove question"
                        className="h-8 shrink-0 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Remove
                    </Button>
                </div>

                {children}
            </CardContent>
        </Card>
    );
}

function MobileQuestionTypePicker({ onAdd }) {
    return (
        <div className="w-full min-w-0 sm:hidden">
            <Select value="" onValueChange={(value) => {
                const type = questionTypes.find((item) => item.id === value);
                if (type) onAdd(type);
            }}>
                <SelectTrigger aria-label="Add question type" className="min-h-11 w-full min-w-0">
                    <SelectValue placeholder="Add a question…" />
                </SelectTrigger>
                <SelectContent position="popper" className="max-w-[calc(100vw-2rem)]">
                    {questionTypes.map((type) => (
                        <SelectItem key={type.id} value={type.id} className="min-h-11 whitespace-normal">
                            {type.title}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

function DifficultySelect({ questionKey, value, onValueChange }) {
    return (
        <>
            <input
                type="hidden"
                name={getQuestionFieldName(questionKey, "difficulty")}
                value={value}
            />

            <Select value={value} onValueChange={onValueChange}>
                <SelectTrigger className="h-10 w-full rounded-lg bg-background px-3 text-sm sm:w-40">
                    <SelectValue placeholder="Difficulty" />
                </SelectTrigger>

                <SelectContent
                    position="popper"
                    align="end"
                    sideOffset={6}
                    className="max-h-60 w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl p-1"
                >
                    <SelectItem value="easy" className="min-h-10">
                        Easy
                    </SelectItem>

                    <SelectItem value="average" className="min-h-10">
                        Average
                    </SelectItem>

                    <SelectItem value="hard" className="min-h-10">
                        Hard
                    </SelectItem>
                </SelectContent>
            </Select>
        </>
    );
}

function DiagramTypeSelect({ questionKey, value, onValueChange }) {
    return (
        <>
            <input
                type="hidden"
                name={getQuestionFieldName(questionKey, "diagramType")}
                value={value}
            />

            <Select value={value} onValueChange={onValueChange}>
                <SelectTrigger className="h-10 w-full min-w-0 rounded-lg bg-background px-3 text-sm [&>span]:truncate">
                    <SelectValue placeholder="Select diagram type" />
                </SelectTrigger>

                <SelectContent
                    position="popper"
                    align="start"
                    sideOffset={6}
                    className="max-h-72 w-[min(360px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1"
                >
                    <SelectGroup>
                        {diagramTypeOptions.map((diagramType) => (
                            <SelectItem
                                key={diagramType.value}
                                value={diagramType.value}
                                className="min-h-10"
                            >
                                {diagramType.label}
                            </SelectItem>
                        ))}
                    </SelectGroup>
                </SelectContent>
            </Select>
        </>
    );
}


// The lessons a new question may be filed under, provided by the builder.
// Each question card picks its own lesson from these.
const BuilderLessonsContext = React.createContext([]);

function QuestionLessonSelect({ questionKey, value, onChange }) {
    const lessons = React.useContext(BuilderLessonsContext);
    if (!lessons.length) return null;
    const id = `${questionKey}-lesson`;
    return (
        <div className="mb-4 space-y-2">
            <Label htmlFor={id} className="text-sm font-medium">
                Lesson <span className="text-destructive">*</span>
            </Label>
            <select
                id={id}
                value={value == null ? "" : String(value)}
                onChange={(event) => onChange(event.target.value)}
                className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
            >
                <option value="" disabled>
                    Choose the lesson this question belongs to
                </option>
                {lessons.map((lesson) => (
                    <option key={lesson.id} value={String(lesson.id)}>
                        {lesson.majorCategoryTitle} / {lesson.middleCategoryTitle} / {lesson.name}
                    </option>
                ))}
            </select>
        </div>
    );
}

function QuestionMetaFields({ questionKey, data, onFieldChange }) {
    return (
        <div className="border-t border-border pt-4">
            <div className="mb-4 space-y-2">
                <Label htmlFor={`${questionKey}-explanation`} className="text-sm font-medium">
                    Explanation
                    <span className="ml-1 font-normal text-muted-foreground">(shown after answering)</span>
                </Label>
                <Textarea
                    id={`${questionKey}-explanation`}
                    value={data.explanation ?? ""}
                    onChange={(event) => onFieldChange("explanation", event.target.value)}
                    placeholder="Why the correct answer is right. For choice questions, explain each wrong option on the choice itself."
                    className="min-h-16 resize-y text-sm"
                />
            </div>

            <QuestionLessonSelect
                questionKey={questionKey}
                value={data.lessonId}
                onChange={(value) => onFieldChange("lessonId", value)}
            />
            {data.suggestedLessonTitle && (
                <p className="-mt-2 mb-3 text-xs leading-5 text-muted-foreground">
                    Suggested lesson: {data.suggestedLessonTitle}
                </p>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-sm font-medium text-foreground">
                        Difficulty Level
                    </p>

                    <p className="mt-0.5 text-xs text-muted-foreground">
                        Points are assigned later in quizzes, middle exams, or mock exams.
                    </p>
                </div>

                <DifficultySelect
                    questionKey={questionKey}
                    value={data.difficulty}
                    onValueChange={(value) => onFieldChange("difficulty", value)}
                />
            </div>
        </div>
    );
}

function QuestionPromptFields({
                                  questionKey,
                                  data,
                                  onFieldChange,
                                  errors = {},
                              }) {
    return (
        <div className="space-y-3">
            <div className="space-y-2">
                <Label
                    htmlFor={`${questionKey}-question-text`}
                    className="text-sm font-medium"
                >
                    Question Prompt
                    <span className="ml-1 text-destructive">*</span>
                </Label>

                <Textarea
                    id={`${questionKey}-question-text`}
                    name={getQuestionFieldName(questionKey, "question")}
                    value={data.question ?? ""}
                    aria-invalid={Boolean(errors.question)}
                    onChange={(event) => onFieldChange("question", event.target.value)}
                    placeholder="Write the question, scenario, or instructions..."
                    className={`min-h-24 resize-y ${
                        errors.question
                            ? "border-destructive focus-visible:ring-destructive"
                            : ""
                    }`}
                />

                <FieldError message={errors.question} />
            </div>

            <details className="rounded-md border border-dashed border-border px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                    Add question image
                </summary>

                <div className="mt-3">
                    {data.imageKey && !data.image && (
                        <img
                            src={getFileViewUrl(data.imageKey)}
                            alt="Extracted source question"
                            className="mb-3 max-h-64 rounded-md border object-contain"
                        />
                    )}
                    <ImageUpload
                        id={`${questionKey}-question-image`}
                        name={getQuestionFieldName(questionKey, "image")}
                        label="Question Image"
                        file={data.image}
                        error={errors.image}
                        onFileChange={(file) => onFieldChange("image", file)}
                        description="Optional image displayed with the question."
                    />
                </div>
            </details>
        </div>
    );
}

function SubQuestions({
                          questionKey,
                          data,
                          onDataChange,
                          onFieldChange,
                          errors = {},
                      }) {
    const subQuestions = data.subQuestions ?? [];

    function addSubQuestion() {
        onDataChange((currentData) => ({
            ...currentData,
            subQuestions: [
                ...(currentData.subQuestions ?? []),
                {
                    question: "",
                    correctAnswer: "",
                },
            ],
        }));
    }

    function removeSubQuestion(indexToRemove) {
        onDataChange((currentData) => ({
            ...currentData,
            subQuestions: currentData.subQuestions.filter(
                (_, index) => index !== indexToRemove,
            ),
        }));
    }

    return (
        <div className="space-y-3 rounded-md border border-dashed border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-foreground">
                        Sub-Questions
                        <span className="ml-1 text-xs font-normal text-muted-foreground">
              (Optional)
            </span>
                    </p>

                    <p className="mt-0.5 text-xs text-muted-foreground">
                        Add follow-up questions based on the main problem.
                    </p>
                </div>

                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addSubQuestion}
                >
                    <Plus className="mr-2 h-4 w-4" />
                    Add Sub-Question
                </Button>
            </div>

            {subQuestions.length > 0 && (
                <div className="space-y-3">
                    {subQuestions.map((subQuestion, index) => {
                        const questionError = errors[`subQuestions.${index}.question`];

                        const answerError = errors[`subQuestions.${index}.correctAnswer`];

                        return (
                            <div
                                key={`${questionKey}-sub-question-${index}`}
                                className={`rounded-md border bg-muted/20 p-3 ${
                                    questionError || answerError
                                        ? "border-destructive/70"
                                        : "border-border"
                                }`}
                            >
                                <div className="mb-3 flex items-center justify-between gap-3">
                                    <p className="text-sm font-medium text-foreground">
                                        Sub-Question {index + 1}
                                    </p>

                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => removeSubQuestion(index)}
                                        className="h-8 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    >
                                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                                        Remove
                                    </Button>
                                </div>

                                <div className="space-y-3">
                                    <div className="space-y-2">
                                        <Label
                                            htmlFor={`${questionKey}-sub-question-${index}`}
                                            className="text-xs font-medium"
                                        >
                                            Question
                                            <span className="ml-1 text-destructive">*</span>
                                        </Label>

                                        <Textarea
                                            id={`${questionKey}-sub-question-${index}`}
                                            value={subQuestion.question ?? ""}
                                            aria-invalid={Boolean(questionError)}
                                            onChange={(event) =>
                                                onFieldChange(
                                                    `subQuestions.${index}.question`,
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="Write the follow-up question..."
                                            className={`min-h-16 resize-y ${
                                                questionError
                                                    ? "border-destructive focus-visible:ring-destructive"
                                                    : ""
                                            }`}
                                        />

                                        <FieldError message={questionError} />
                                    </div>

                                    <div className="space-y-2">
                                        <Label
                                            htmlFor={`${questionKey}-sub-answer-${index}`}
                                            className="text-xs font-medium"
                                        >
                                            Expected Answer
                                            <span className="ml-1 text-destructive">*</span>
                                        </Label>

                                        <Textarea
                                            id={`${questionKey}-sub-answer-${index}`}
                                            value={subQuestion.correctAnswer ?? ""}
                                            aria-invalid={Boolean(answerError)}
                                            onChange={(event) =>
                                                onFieldChange(
                                                    `subQuestions.${index}.correctAnswer`,
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="Accepted answer, keywords, or key points..."
                                            className={`min-h-16 resize-y ${
                                                answerError
                                                    ? "border-destructive focus-visible:ring-destructive"
                                                    : ""
                                            }`}
                                        />

                                        <FieldError message={answerError} />
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/** Radio group for one right answer; a plain grid of checkboxes for several. */
function ChoiceGroup({ multiple, value, onValueChange, className, children }) {
    if (multiple) {
        return <div className={className}>{children}</div>;
    }
    return (
        <RadioGroup value={value} onValueChange={onValueChange} className={className}>
            {children}
        </RadioGroup>
    );
}

function MultipleAnswers(props) {
    return <MultipleChoices {...props} multiple />;
}

function MultipleChoices({
                             questionKey,
                             questionNumber,
                             onRemove,
                             data,
                             onDataChange,
                             errors = {},
                             multiple = false,
                         }) {
    const choices = data.choices ?? [];
    const correctCount = choices.filter((choice) => choice.isCorrect).length;

    function toggleCorrectChoice(toggledIndex) {
        onDataChange((currentData) => ({
            ...currentData,
            correctChoiceIndex: null,
            choices: currentData.choices.map((choice, index) =>
                index === toggledIndex ? { ...choice, isCorrect: !choice.isCorrect } : choice,
            ),
        }));
    }

    function onFieldChange(path, value) {
        onDataChange((currentData) => updateDataAtPath(currentData, path, value));
    }

    function chooseCorrectChoice(correctIndex) {
        onDataChange((currentData) => ({
            ...currentData,
            correctChoiceIndex: correctIndex,
            choices: currentData.choices.map((choice, index) => ({
                ...choice,
                isCorrect: index === correctIndex,
            })),
        }));
    }

    function addChoice() {
        onDataChange((currentData) => ({
            ...currentData,
            choices: [
                ...(currentData.choices ?? []),
                { choiceText: "", image: null, explanation: "", isCorrect: false },
            ],
        }));
    }

    function removeChoice(indexToRemove) {
        onDataChange((currentData) => {
            const next = (currentData.choices ?? []).filter((_, i) => i !== indexToRemove);
            let correctIndex = currentData.correctChoiceIndex;
            if (correctIndex === indexToRemove) correctIndex = null;
            else if (correctIndex != null && correctIndex > indexToRemove) correctIndex -= 1;
            return {
                ...currentData,
                choices: next,
                correctChoiceIndex: correctIndex,
            };
        });
    }

    return (
        <CompactQuestionCard
            type={multiple ? "Multi" : "MCQ"}
            title={multiple ? "Multiple Answer Question" : "Multiple Choice Question"}
            questionNumber={questionNumber}
            onRemove={onRemove}
            errors={errors}
        >
            <QuestionPromptFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p className="text-sm font-medium text-foreground">
                            Answer Choices
                            <span className="ml-1 text-destructive">*</span>
                        </p>

                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {multiple
                                ? "Fill every choice and tick every correct one. Learners are told how many to select, and only an exact match earns the mark."
                                : "Fill every choice and select one correct answer."}{" "}
                            Choices are shuffled when a learner retakes, so write each one to stand on its own.
                        </p>
                    </div>

                    {multiple && !errors.correctChoiceIndex && (
                        <span className="text-xs font-medium text-muted-foreground">
                            Learners see &ldquo;Select {correctCount || "…"}&rdquo;
                        </span>
                    )}

                    {errors.correctChoiceIndex && (
                        <span className="text-xs font-medium text-destructive">
              Correct answer required
            </span>
                    )}
                </div>

                {choicesCanShuffle(choices) ? null : (
                    <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                        A choice here names another choice (such as &ldquo;A and B&rdquo; or
                        &ldquo;All of the above&rdquo;), so this question&apos;s choices will keep
                        this order on retakes. Rewrite it to name the content instead if you want
                        them shuffled.
                    </p>
                )}

                <ChoiceGroup
                    multiple={multiple}
                    value={
                        data.correctChoiceIndex === null
                            ? ""
                            : String(data.correctChoiceIndex)
                    }
                    onValueChange={(value) => chooseCorrectChoice(Number(value))}
                    className="grid gap-3 sm:grid-cols-2"
                >
                    {choices.map((choice, index) => {
                        const letter = String.fromCharCode(65 + index);

                        const choiceError = errors[`choices.${index}.choiceText`];

                        const imageError = errors[`choices.${index}.image`];

                        const isCorrect = multiple
                            ? Boolean(choice.isCorrect)
                            : data.correctChoiceIndex === index;

                        return (
                            <div
                                key={`${questionKey}-choice-${index}`}
                                className={`relative rounded-md border p-3 transition ${
                                    isCorrect
                                        ? "border-primary bg-primary/5"
                                        : choiceError || imageError
                                            ? "border-destructive/70 bg-destructive/5"
                                            : "border-border bg-muted/20"
                                }`}
                            >
                                {choices.length > 2 && (
                                    <button
                                        type="button"
                                        aria-label={`Remove choice ${letter}`}
                                        onClick={() => removeChoice(index)}
                                        className="absolute right-1.5 top-1.5 rounded p-0.5 text-muted-foreground/60 transition hover:bg-destructive/10 hover:text-destructive"
                                    >
                                        <XIcon className="h-3.5 w-3.5" />
                                    </button>
                                )}
                                <div className="flex items-center gap-2">
                                    {multiple ? (
                                        <Checkbox
                                            id={`${questionKey}-correct-${index}`}
                                            checked={isCorrect}
                                            onCheckedChange={() => toggleCorrectChoice(index)}
                                            aria-label={`Choice ${letter} is correct`}
                                            className="shrink-0"
                                        />
                                    ) : (
                                        <RadioGroupItem
                                            id={`${questionKey}-correct-${index}`}
                                            value={String(index)}
                                            className="shrink-0"
                                        />
                                    )}

                                    <Label
                                        htmlFor={`${questionKey}-correct-${index}`}
                                        className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded border text-xs font-semibold ${
                                            isCorrect
                                                ? "border-primary bg-primary text-primary-foreground"
                                                : "bg-background"
                                        }`}
                                    >
                                        {letter}
                                    </Label>

                                    <Input
                                        name={getQuestionFieldName(
                                            questionKey,
                                            `choices[${index}].choiceText`,
                                        )}
                                        value={choice.choiceText ?? ""}
                                        aria-invalid={Boolean(choiceError)}
                                        onChange={(event) =>
                                            onFieldChange(
                                                `choices.${index}.choiceText`,
                                                event.target.value,
                                            )
                                        }
                                        placeholder={`Choice ${letter}`}
                                        className={`h-8 min-w-0 ${
                                            choiceError
                                                ? "border-destructive focus-visible:ring-destructive"
                                                : ""
                                        }`}
                                    />
                                </div>

                                <div className="ml-9 mt-2">
                                    <FieldError message={choiceError} />
                                </div>

                                <details className="mt-3">
                                    <summary className="cursor-pointer text-xs text-muted-foreground">
                                        Add image or explanation
                                        <span className="ml-1">(Optional)</span>
                                    </summary>

                                    <div className="mt-3 space-y-3">
                                        {choice.imageKey && !choice.image && (
                                            <img
                                                src={getFileViewUrl(choice.imageKey)}
                                                alt={`Extracted source choice ${letter}`}
                                                className="max-h-40 rounded-md border object-contain"
                                            />
                                        )}
                                        <ImageUpload
                                            id={`${questionKey}-choice-image-${index}`}
                                            name={getQuestionFieldName(
                                                questionKey,
                                                `choices[${index}].image`,
                                            )}
                                            label="Choice Image"
                                            file={choice.image}
                                            error={imageError}
                                            onFileChange={(file) =>
                                                onFieldChange(`choices.${index}.image`, file)
                                            }
                                            description="Optional image for this answer choice."
                                        />

                                        <Textarea
                                            value={choice.explanation ?? ""}
                                            onChange={(event) =>
                                                onFieldChange(
                                                    `choices.${index}.explanation`,
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="Optional explanation shown after answering..."
                                            className="min-h-16 resize-y text-xs"
                                        />
                                    </div>
                                </details>
                            </div>
                        );
                    })}
                </ChoiceGroup>

                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={addChoice}
                >
                    <Plus className="h-3.5 w-3.5" />
                    Add Choice
                </Button>

                <FieldError message={errors.correctChoiceIndex} />
                <FieldError message={errors.choices} />
            </div>

            <QuestionMetaFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
            />
        </CompactQuestionCard>
    );
}

function ShortAnswer({
                         questionKey,
                         questionNumber,
                         onRemove,
                         data,
                         onDataChange,
                         errors = {},
                     }) {
    function onFieldChange(path, value) {
        onDataChange((currentData) => updateDataAtPath(currentData, path, value));
    }

    return (
        <CompactQuestionCard
            type="Short Answer"
            title="Short Answer Question"
            questionNumber={questionNumber}
            onRemove={onRemove}
            errors={errors}
        >
            <QuestionPromptFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <div className="space-y-2 border-t border-border pt-4">
                <Label
                    htmlFor={`${questionKey}-correct-answer`}
                    className="text-sm font-medium"
                >
                    Correct Answer
                    <span className="ml-1 text-destructive">*</span>
                </Label>

                <Textarea
                    id={`${questionKey}-correct-answer`}
                    value={data.correctAnswer ?? ""}
                    aria-invalid={Boolean(errors.correctAnswer)}
                    onChange={(event) =>
                        onFieldChange("correctAnswer", event.target.value)
                    }
                    placeholder="Enter the exact answer or accepted keywords..."
                    className={`min-h-20 resize-y ${
                        errors.correctAnswer
                            ? "border-destructive focus-visible:ring-destructive"
                            : ""
                    }`}
                />

                <p className="text-xs text-muted-foreground">
                    Short answers use exact-match checking automatically.
                </p>

                <FieldError message={errors.correctAnswer} />
            </div>

            <QuestionMetaFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
            />
        </CompactQuestionCard>
    );
}

const BLANK_CANDIDATES_HEADING = "Candidates:";

function blankLabel(index) {
    return `(${String.fromCharCode(65 + index)})`;
}

function splitTerms(text) {
    return String(text ?? "")
        .split(/[,\n]/)
        .map((term) => term.trim())
        .filter(Boolean);
}

/**
 * The learner-facing stem: the passage, then (when asked) the candidate list holding
 * every right term plus the distractors in a shuffled order, so the list gives
 * nothing away by position. The same shape certification generation writes.
 */
function composeBlankPassage(data) {
    const passage = (data.question ?? "").trim();
    if (!data.showCandidates) return passage;
    const seen = new Set();
    const candidates = [
        ...(data.blanks ?? []).map((blank) => (blank.term ?? "").trim()),
        ...splitTerms(data.distractors),
    ].filter((term) => {
        const key = term.toLowerCase();
        if (!term || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    for (let i = candidates.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    return `${passage}\n\n${BLANK_CANDIDATES_HEADING} ${candidates.join(", ")}`;
}

function FillInTheBlanks({
                             questionKey,
                             questionNumber,
                             onRemove,
                             data,
                             onDataChange,
                             errors = {},
                         }) {
    const blanks = data.blanks ?? [];

    function onFieldChange(path, value) {
        onDataChange((currentData) => updateDataAtPath(currentData, path, value));
    }

    function addBlank() {
        onDataChange((currentData) => ({
            ...currentData,
            blanks: [...(currentData.blanks ?? []), { term: "", variations: "" }],
        }));
    }

    function removeBlank(indexToRemove) {
        onDataChange((currentData) => ({
            ...currentData,
            blanks: (currentData.blanks ?? []).filter((_, index) => index !== indexToRemove),
        }));
    }

    function insertMarker(index) {
        onDataChange((currentData) => {
            const passage = currentData.question ?? "";
            const spacer = passage && !passage.endsWith(" ") ? " " : "";
            return { ...currentData, question: `${passage}${spacer}${blankLabel(index)}` };
        });
    }

    return (
        <CompactQuestionCard
            type="Blanks"
            title="Fill in the Blanks Question"
            questionNumber={questionNumber}
            onRemove={onRemove}
            errors={errors}
        >
            <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs leading-5 text-muted-foreground">
                Write a short passage and put <span className="font-semibold text-foreground">(A)</span>,{" "}
                <span className="font-semibold text-foreground">(B)</span>, … where each term belongs.
                Learners type one term per blank, and each blank is marked by exact match.
            </p>

            <QuestionPromptFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <div className="space-y-3 border-t border-border pt-4">
                <div>
                    <p className="text-sm font-medium text-foreground">
                        Blanks
                        <span className="ml-1 text-destructive">*</span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        The exact term for each blank. Add other accepted spellings, separated by commas.
                    </p>
                </div>

                {blanks.map((blank, index) => {
                    const label = blankLabel(index);
                    const termError = errors[`blanks.${index}.term`];
                    const markerError = errors[`blanks.${index}.marker`];
                    return (
                        <div
                            key={`${questionKey}-blank-${index}`}
                            className={`rounded-md border p-3 ${
                                termError || markerError
                                    ? "border-destructive/70 bg-destructive/5"
                                    : "border-border bg-muted/20"
                            }`}
                        >
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="flex h-8 w-10 shrink-0 items-center justify-center rounded border bg-background text-xs font-semibold">
                                    {label}
                                </span>
                                <Input
                                    value={blank.term ?? ""}
                                    aria-invalid={Boolean(termError)}
                                    onChange={(event) =>
                                        onFieldChange(`blanks.${index}.term`, event.target.value)
                                    }
                                    placeholder="Correct term"
                                    className="h-8 min-w-0 flex-1"
                                />
                                <Input
                                    value={blank.variations ?? ""}
                                    onChange={(event) =>
                                        onFieldChange(`blanks.${index}.variations`, event.target.value)
                                    }
                                    placeholder="Also accept (optional)"
                                    className="h-8 min-w-0 flex-1"
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-2 text-xs"
                                    onClick={() => insertMarker(index)}
                                >
                                    Insert {label}
                                </Button>
                                {blanks.length > 1 && (
                                    <button
                                        type="button"
                                        aria-label={`Remove blank ${label}`}
                                        onClick={() => removeBlank(index)}
                                        className="rounded p-1 text-muted-foreground/70 transition hover:bg-destructive/10 hover:text-destructive"
                                    >
                                        <XIcon className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>
                            <div className="mt-1 space-y-1 pl-12">
                                <FieldError message={termError} />
                                <FieldError message={markerError} />
                            </div>
                        </div>
                    );
                })}

                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={addBlank}
                    disabled={blanks.length >= 26}
                >
                    <Plus className="h-3.5 w-3.5" />
                    Add Blank
                </Button>
                <FieldError message={errors.blanks} />
            </div>

            <div className="space-y-2 border-t border-border pt-4">
                <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox
                        checked={Boolean(data.showCandidates)}
                        onCheckedChange={(checked) => onFieldChange("showCandidates", Boolean(checked))}
                    />
                    Show a candidate list under the passage
                </label>
                {data.showCandidates && (
                    <>
                        <Textarea
                            value={data.distractors ?? ""}
                            onChange={(event) => onFieldChange("distractors", event.target.value)}
                            placeholder="Distractors: related terms that are wrong here, separated by commas"
                            className="min-h-16 resize-y text-sm"
                        />
                        <p className="text-xs text-muted-foreground">
                            The list mixes your correct terms with these distractors in a random order.
                        </p>
                    </>
                )}
            </div>

            <QuestionMetaFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
            />
        </CompactQuestionCard>
    );
}

function Descriptive({
                         questionKey,
                         questionNumber,
                         onRemove,
                         data,
                         onDataChange,
                         errors = {},
                     }) {
    function onFieldChange(path, value) {
        onDataChange((currentData) => updateDataAtPath(currentData, path, value));
    }

    return (
        <CompactQuestionCard
            type="Descriptive"
            title="Descriptive Question"
            questionNumber={questionNumber}
            onRemove={onRemove}
            errors={errors}
        >
            <QuestionPromptFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <div className="space-y-2 border-t border-border pt-4">
                <Label
                    htmlFor={`${questionKey}-rubric`}
                    className="text-sm font-medium"
                >
                    Model Answer / Rubric
                    <span className="ml-1 text-destructive">*</span>
                </Label>

                <Textarea
                    id={`${questionKey}-rubric`}
                    value={data.rubricBasedAnswer ?? ""}
                    aria-invalid={Boolean(errors.rubricBasedAnswer)}
                    onChange={(event) =>
                        onFieldChange("rubricBasedAnswer", event.target.value)
                    }
                    placeholder="Write the expected explanation, key points, or grading guide..."
                    className={`min-h-28 resize-y ${
                        errors.rubricBasedAnswer
                            ? "border-destructive focus-visible:ring-destructive"
                            : ""
                    }`}
                />

                <p className="text-xs text-muted-foreground">
                    Descriptive answers use the rubric automatically.
                </p>

                <FieldError message={errors.rubricBasedAnswer} />
            </div>

            <QuestionMetaFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
            />
        </CompactQuestionCard>
    );
}

function ProblemSolving({
                            questionKey,
                            questionNumber,
                            onRemove,
                            data,
                            onDataChange,
                            errors = {},
                        }) {
    function onFieldChange(path, value) {
        onDataChange((currentData) => updateDataAtPath(currentData, path, value));
    }

    const solution = data.rubricBasedAnswer ?? "";

    return (
        <CompactQuestionCard
            type="Problem Solving"
            title="Problem Solving Question"
            questionNumber={questionNumber}
            onRemove={onRemove}
            errors={errors}
        >
            <QuestionPromptFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <div className="space-y-2 border-t border-border pt-4">
                <Label
                    htmlFor={`${questionKey}-solution`}
                    className="text-sm font-medium"
                >
                    Worked Solution
                    <span className="ml-1 text-destructive">*</span>
                </Label>

                <Textarea
                    id={`${questionKey}-solution`}
                    value={solution}
                    spellCheck={false}
                    aria-invalid={Boolean(errors.rubricBasedAnswer)}
                    onChange={(event) =>
                        onFieldChange("rubricBasedAnswer", event.target.value)
                    }
                    placeholder={"One step per line, maths between \\( and \\):\n\\(V = I \\times R\\)\n\\(V = \\pu{3 A} \\times \\pu{4 \\Omega} = \\pu{12 V}\\)\n\nFinal answer: \\(\\pu{12 V}\\)"}
                    className={`min-h-36 resize-y font-mono text-[13px] leading-6 ${
                        errors.rubricBasedAnswer
                            ? "border-destructive focus-visible:ring-destructive"
                            : ""
                    }`}
                />

                <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-3">
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                        As the learner will see it
                    </p>
                    <MathLines
                        text={solution}
                        placeholder="The typeset solution appears here."
                    />
                </div>

                <p className="text-xs text-muted-foreground">
                    The examiner marks against every step, so a solution with only
                    the final answer leaves it no way to award method marks.
                </p>

                <FieldError message={errors.rubricBasedAnswer} />
            </div>

            <QuestionMetaFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
            />
        </CompactQuestionCard>
    );
}

function Programming({
                         questionKey,
                         questionNumber,
                         onRemove,
                         data,
                         onDataChange,
                         errors = {},
                     }) {
    function onFieldChange(path, value) {
        onDataChange((currentData) => updateDataAtPath(currentData, path, value));
    }

    return (
        <CompactQuestionCard
            type="Programming"
            title="Programming Question"
            questionNumber={questionNumber}
            onRemove={onRemove}
            errors={errors}
        >
            <QuestionPromptFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <div className="space-y-2 border-t border-border pt-4">
                <Label
                    htmlFor={`${questionKey}-starter-code`}
                    className="text-sm font-medium"
                >
                    Starter Code
                    <span className="ml-1 font-normal text-muted-foreground">
            (Optional)
          </span>
                </Label>

                <Textarea
                    id={`${questionKey}-starter-code`}
                    value={data.starterCode ?? ""}
                    onChange={(event) => onFieldChange("starterCode", event.target.value)}
                    spellCheck={false}
                    placeholder="// Optional code template..."
                    className="min-h-32 resize-y font-mono text-sm"
                />
            </div>

            <div className="space-y-2 border-t border-border pt-4">
                <Label
                    htmlFor={`${questionKey}-expected-output`}
                    className="text-sm font-medium"
                >
                    Expected Output
                    <span className="ml-1 text-destructive">*</span>
                </Label>

                <Textarea
                    id={`${questionKey}-expected-output`}
                    value={data.expectedOutput ?? ""}
                    aria-invalid={Boolean(errors.expectedOutput)}
                    onChange={(event) => onFieldChange("expectedOutput", event.target.value)}
                    spellCheck={false}
                    placeholder={"Exactly what a correct program prints, e.g.\nTotal: 150"}
                    className={`min-h-24 resize-y font-mono text-sm ${
                        errors.expectedOutput
                            ? "border-destructive focus-visible:ring-destructive"
                            : ""
                    }`}
                />

                <p className="text-xs text-muted-foreground">
                    The learner&apos;s program runs once with no input; its output must
                    match this exactly (trailing spaces are ignored).
                </p>

                <FieldError message={errors.expectedOutput} />
            </div>

            <SubQuestions
                questionKey={questionKey}
                data={data}
                onDataChange={onDataChange}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <QuestionMetaFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
            />
        </CompactQuestionCard>
    );
}

function Diagram({
                     questionKey,
                     questionNumber,
                     onRemove,
                     data,
                     onDataChange,
                     errors = {},
                 }) {
    const diagramTimerRef = useRef(null);

    useEffect(() => {
        return () => cancelIdleWork(diagramTimerRef.current);
    }, []);

    function onFieldChange(path, value) {
        onDataChange((currentData) => updateDataAtPath(currentData, path, value));
    }

    function handleReferenceDiagramChange(xml) {
        cancelIdleWork(diagramTimerRef.current);

        diagramTimerRef.current = scheduleIdleWork(() => {
            try {
                const { nodes, edges } = extractDiagramData(xml);

                onDataChange((currentData) => ({
                    ...currentData,
                    referenceDiagramXml: xml,
                    referenceDiagramNodes: nodes,
                    referenceDiagramEdges: edges,
                }));
            } catch (error) {
                console.error(
                    "Could not extract diagram nodes and connections:",
                    error,
                );

                onDataChange((currentData) => ({
                    ...currentData,
                    referenceDiagramXml: xml,
                    referenceDiagramNodes: [],
                    referenceDiagramEdges: [],
                }));
            }
        }, 600);
    }

    const diagramTypeLabel = getDiagramTypeLabel(data.diagramType);
    const diagramTypeDescription = getDiagramTypeDescription(data.diagramType);

    const hasDiagram = hasSavedDiagram(data.referenceDiagramXml);

    return (
        <CompactQuestionCard
            type="Diagram"
            title="Diagram Question"
            questionNumber={questionNumber}
            onRemove={onRemove}
            errors={errors}
        >
            <QuestionPromptFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
                <div className="space-y-2">
                    <Label className="text-sm font-medium">Diagram Type</Label>

                    <DiagramTypeSelect
                        questionKey={questionKey}
                        value={data.diagramType}
                        onValueChange={(value) => onFieldChange("diagramType", value)}
                    />
                </div>

                <div className="space-y-2">
                    <Label
                        htmlFor={`${questionKey}-instructions`}
                        className="text-sm font-medium"
                    >
                        Instructions
                        <span className="ml-1 font-normal text-muted-foreground">
              (Optional)
            </span>
                    </Label>

                    <Input
                        id={`${questionKey}-instructions`}
                        value={data.instructions ?? ""}
                        onChange={(event) =>
                            onFieldChange("instructions", event.target.value)
                        }
                        placeholder="Example: Include PK and FK labels."
                    />
                </div>
            </div>

            {data.authoringNotes && (
                <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs leading-5 text-muted-foreground">
                    <p className="font-medium text-foreground">Authoring notes</p>
                    <p className="mt-1">{data.authoringNotes}</p>
                </div>
            )}

            <section
                className={`overflow-hidden rounded-xl border bg-background ${
                    errors.referenceDiagramXml ? "border-destructive/70" : "border-border"
                }`}
            >
                <div className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/30">
                            <Workflow className="h-5 w-5 text-primary" />
                        </div>

                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-foreground">
                                    Reference Diagram
                                    <span className="ml-1 text-destructive">*</span>
                                </p>

                                <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {diagramTypeLabel}
                </span>
                            </div>

                            <p className="mt-1 text-sm leading-5 text-muted-foreground">
                                {diagramTypeDescription} Create the correct reference diagram that learners will be compared against.
                            </p>

                            <p
                                className={`mt-2 text-xs font-medium ${
                                    hasDiagram ? "text-primary" : "text-muted-foreground"
                                }`}
                            >
                                {hasDiagram
                                    ? "Reference diagram saved automatically."
                                    : "No reference diagram created yet."}
                            </p>
                        </div>
                    </div>

                    <BigDialog
                        title={`${diagramTypeLabel} Editor`}
                        description="Your diagram is saved automatically while you edit."
                        trigger={
                            <Button type="button" size="sm" className="shrink-0">
                                <Maximize className="mr-2 h-4 w-4" />
                                Open Editor
                            </Button>
                        }
                        content={
                            <div className="h-full w-full overflow-hidden rounded-lg border border-border bg-card shadow-sm">
                                <DiagramArea
                                    diagramType={data.diagramType}
                                    initialXml={data.referenceDiagramXml || undefined}
                                    onChange={handleReferenceDiagramChange}
                                />
                            </div>
                        }
                    />
                </div>

                {errors.referenceDiagramXml && (
                    <div className="border-t border-destructive/30 bg-destructive/5 px-4 py-3">
                        <FieldError message={errors.referenceDiagramXml} />
                    </div>
                )}
            </section>

            <SubQuestions
                questionKey={questionKey}
                data={data}
                onDataChange={onDataChange}
                onFieldChange={onFieldChange}
                errors={errors}
            />

            <QuestionMetaFields
                questionKey={questionKey}
                data={data}
                onFieldChange={onFieldChange}
            />
        </CompactQuestionCard>
    );
}


function getQuestionGenerationFileIcon(file) {
    const fileType = file.file?.type ?? "";
    const fileName = (file.file?.name ?? "").toLowerCase();

    if (
        fileType.includes("pdf") ||
        fileName.endsWith(".pdf") ||
        fileType.includes("word") ||
        fileName.endsWith(".doc") ||
        fileName.endsWith(".docx")
    ) {
        return <FileText className="h-4 w-4 opacity-60" />;
    }

    if (
        fileType.includes("zip") ||
        fileType.includes("archive") ||
        fileName.endsWith(".zip") ||
        fileName.endsWith(".rar")
    ) {
        return <FileArchive className="h-4 w-4 opacity-60" />;
    }

    if (
        fileType.includes("csv") ||
        fileType.includes("excel") ||
        fileName.endsWith(".csv") ||
        fileName.endsWith(".xls") ||
        fileName.endsWith(".xlsx")
    ) {
        return <FileSpreadsheet className="h-4 w-4 opacity-60" />;
    }

    if (fileType.includes("video/")) {
        return <Video className="h-4 w-4 opacity-60" />;
    }

    if (fileType.includes("audio/")) {
        return <Headphones className="h-4 w-4 opacity-60" />;
    }

    if (fileType.startsWith("image/")) {
        return <Image className="h-4 w-4 opacity-60" />;
    }

    return <FileIcon className="h-4 w-4 opacity-60" />;
}

function getQuestionGenerationFileType(file) {
    const fileType = file.file?.type ?? "";
    const fileName = (file.file?.name ?? "").toLowerCase();

    if (fileType.includes("pdf") || fileName.endsWith(".pdf")) {
        return "PDF";
    }

    if (
        fileType.includes("word") ||
        fileName.endsWith(".doc") ||
        fileName.endsWith(".docx")
    ) {
        return "WORD";
    }

    if (fileType.includes("csv") || fileName.endsWith(".csv")) {
        return "CSV";
    }

    return fileType.split("/")[1]?.toUpperCase() || "UNKNOWN";
}

function QuestionFileGeneratorDialog({
                                         open,
                                         onOpenChange,
                                         onGenerate,
                                         selectedCertification,
                                         isGenerating = false,
                                     }) {
    const maxFiles = 10;
    const maxSizeMB = 50;
    const maxSize = maxSizeMB * 1024 * 1024;

    const [submitError, setSubmitError] = useState("");
    const generationOptions = {
        total: DEFAULT_GENERATION_TARGET,
        questionType: "AUTO",
        easy: Math.floor(DEFAULT_GENERATION_TARGET / 3),
        average: DEFAULT_GENERATION_TARGET - 2 * Math.floor(DEFAULT_GENERATION_TARGET / 3),
        hard: Math.floor(DEFAULT_GENERATION_TARGET / 3),
    };

    const [
        { files, isDragging, errors },
        {
            handleDragEnter,
            handleDragLeave,
            handleDragOver,
            handleDrop,
            openFileDialog,
            removeFile,
            clearFiles,
            getInputProps,
        },
    ] = useFileUpload({
        accept: [
            "application/pdf",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "text/csv",
            ".pdf",
            ".doc",
            ".docx",
            ".csv",
        ].join(","),
        initialFiles: [],
        maxFiles,
        maxSize,
        multiple: true,
    });

    // Where each uploaded exam came from and whether REBYU may use it, keyed by file id.
    const [provenance, setProvenance] = useState({});

    function resetGeneratorForm() {
        clearFiles();
        setProvenance({});
        setSubmitError("");
    }

    function handleDialogOpenChange(nextOpen) {
        if (isGenerating) {
            return;
        }

        if (!nextOpen) {
            resetGeneratorForm();
        }

        onOpenChange(nextOpen);
    }

    function handleCancel() {
        if (isGenerating) {
            return;
        }

        resetGeneratorForm();
        onOpenChange(false);
    }

    async function handleGenerate() {
        const selectedDocuments = files.map((item) => item.file);

        setSubmitError("");

        if (selectedDocuments.length === 0) {
            setSubmitError("Upload at least one previous exam.");
            return;
        }
        const sources = files.map((item) => provenance[item.id] ?? EMPTY_PROVENANCE);
        const missingSource = documentsProvenanceProblem(selectedDocuments, sources);
        if (missingSource) {
            setSubmitError(missingSource);
            return;
        }

        try {
            await onGenerate(selectedDocuments, generationOptions, sources.map(toProvenancePayload));
            resetGeneratorForm();
        } catch (error) {
            setSubmitError(
                getBackendErrorMessage(
                    error,
                    "REBYU could not generate questions. Please try again.",
                ),
            );
        }
    }

    return (
        <Dialog open={open} onOpenChange={handleDialogOpenChange}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-5xl">
                <DialogHeader>
                    <DialogTitle>Generate Questions</DialogTitle>

                    <DialogDescription className="leading-6">
                        Generate draft questions for{" "}
                        <span className="font-medium text-foreground">
                            {getCertificationTitle(selectedCertification)}
                        </span>
                        . Upload previous exams and REBYU drafts questions from them.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-5">
                    <section className="space-y-3">
                        <div>
                            <h3 className="text-sm font-semibold text-foreground">
                                Previous exams
                            </h3>

                            <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                Past papers or earlier exam sets for this certification.
                            </p>
                        </div>

                        <div
                            className="flex min-h-64 flex-col items-center overflow-hidden rounded-xl border border-input border-dashed p-5 transition-colors not-data-[files]:justify-center has-[input:focus]:border-ring has-[input:focus]:ring-[3px] has-[input:focus]:ring-ring/50 data-[dragging=true]:bg-accent/50"
                            data-dragging={isDragging || undefined}
                            data-files={files.length > 0 || undefined}
                            onDragEnter={handleDragEnter}
                            onDragLeave={handleDragLeave}
                            onDragOver={handleDragOver}
                            onDrop={handleDrop}
                        >
                            <input
                                {...getInputProps()}
                                aria-label="Upload previous exams for AI question generation"
                                className="sr-only"
                            />

                            <div className="flex flex-col items-center justify-center text-center">
                                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border bg-background">
                                    <UploadCloud className="h-5 w-5 text-muted-foreground" />
                                </div>

                                <p className="text-sm font-semibold text-foreground">
                                    Upload previous exams
                                </p>

                                <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">
                                    PDF, DOC, DOCX, or CSV · Maximum {maxFiles} files · Up
                                    to {formatBytes(maxSize)} each
                                </p>

                                <Button
                                    type="button"
                                    className="mt-4"
                                    onClick={openFileDialog}
                                    variant="outline"
                                    disabled={isGenerating}
                                >
                                    <UploadIcon className="mr-2 h-4 w-4" />
                                    Select Files
                                </Button>
                            </div>
                        </div>

                        {files.length > 0 && (
                            <>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-sm font-medium text-foreground">
                                            Ready for AI analysis
                                        </h4>

                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                            {files.length} of {maxFiles} file
                                            {files.length === 1 ? "" : "s"} selected
                                        </p>
                                    </div>

                                    <div className="flex gap-2">
                                        <Button
                                            type="button"
                                            onClick={openFileDialog}
                                            size="sm"
                                            variant="outline"
                                            disabled={isGenerating}
                                        >
                                            <UploadCloud className="mr-1.5 h-3.5 w-3.5" />
                                            Add Files
                                        </Button>

                                        <Button
                                            type="button"
                                            onClick={clearFiles}
                                            size="sm"
                                            variant="outline"
                                            disabled={isGenerating}
                                        >
                                            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                                            Remove All
                                        </Button>
                                    </div>
                                </div>

                                <div className="overflow-hidden rounded-lg border bg-background">
                                    <Table>
                                        <TableHeader className="text-xs">
                                            <TableRow className="bg-muted/50">
                                                <TableHead className="h-9 py-2">
                                                    File
                                                </TableHead>

                                                <TableHead className="h-9 py-2">
                                                    Type
                                                </TableHead>

                                                <TableHead className="h-9 py-2">
                                                    Size
                                                </TableHead>

                                                <TableHead className="h-9 w-0 py-2 text-right">
                                                    Actions
                                                </TableHead>
                                            </TableRow>
                                        </TableHeader>

                                        <TableBody className="text-[13px]">
                                            {files.map((file) => (
                                                <TableRow key={file.id}>
                                                    <TableCell className="max-w-56 py-2 font-medium">
                                                        <span className="flex items-center gap-2">
                                                            <span className="shrink-0">
                                                                {getQuestionGenerationFileIcon(file)}
                                                            </span>

                                                            <span className="truncate">
                                                                {file.file.name}
                                                            </span>
                                                        </span>
                                                    </TableCell>

                                                    <TableCell className="py-2 text-muted-foreground">
                                                        {getQuestionGenerationFileType(file)}
                                                    </TableCell>

                                                    <TableCell className="py-2 text-muted-foreground">
                                                        {formatBytes(file.file.size)}
                                                    </TableCell>

                                                    <TableCell className="whitespace-nowrap py-2 text-right">
                                                        <Button
                                                            type="button"
                                                            aria-label={`Open ${file.file.name}`}
                                                            className="h-8 w-8 text-muted-foreground/80 hover:bg-transparent hover:text-foreground"
                                                            onClick={() =>
                                                                window.open(
                                                                    file.preview,
                                                                    "_blank",
                                                                    "noopener,noreferrer",
                                                                )
                                                            }
                                                            size="icon"
                                                            variant="ghost"
                                                            disabled={isGenerating}
                                                        >
                                                            <Eye className="h-4 w-4" />
                                                        </Button>

                                                        <Button
                                                            type="button"
                                                            aria-label={`Remove ${file.file.name}`}
                                                            className="h-8 w-8 text-muted-foreground/80 hover:bg-transparent hover:text-foreground"
                                                            onClick={() => removeFile(file.id)}
                                                            size="icon"
                                                            variant="ghost"
                                                            disabled={isGenerating}
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>

                                <div className="space-y-3">
                                    {files.map((file) => {
                                        const value = provenance[file.id] ?? EMPTY_PROVENANCE;
                                        const missing = provenanceProblem(value);
                                        return (
                                            <div key={file.id} className="rounded-lg border bg-background p-3">
                                                <p className="mb-2 text-xs font-semibold text-foreground">
                                                    Source and permission of {file.file.name}{" "}
                                                    <span className={missing ? "font-normal text-destructive" : "font-normal text-emerald-600"}>
                                                        {missing ? `— still needs ${missing}` : "— recorded"}
                                                    </span>
                                                </p>
                                                <DocumentProvenanceFields
                                                    value={value}
                                                    onChange={(next) => setProvenance((current) => ({ ...current, [file.id]: next }))}
                                                    disabled={isGenerating}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        )}

                        {(submitError || errors.length > 0) && (
                            <div
                                className="flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                                role="alert"
                            >
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                <span>{submitError || errors[0]}</span>
                            </div>
                        )}
                    </section>
                </div>

                <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleCancel}
                        disabled={isGenerating}
                    >
                        Cancel
                    </Button>

                    <Button
                        type="button"
                        onClick={handleGenerate}
                        disabled={isGenerating || files.length === 0}
                    >
                        <Sparkles className="mr-2 h-4 w-4" />
                        {isGenerating ? "Generating Drafts..." : "Generate from Previous Exams"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}


function QuestionTypeButton({ questionType, onAdd, disabled }) {
    const Icon = questionType.icon;

    return (
        <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="h-auto w-full justify-start gap-3 whitespace-normal px-3 py-3 text-left"
            onClick={() => onAdd(questionType)}
        >
            <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />

            <span className="min-w-0 text-left">
        <span className="block text-sm font-medium">{questionType.title}</span>

        <span className="mt-0.5 block text-xs font-normal leading-4 text-muted-foreground">
          {questionType.description}
        </span>
      </span>
        </Button>
    );
}

function EmptyState({ icon: Icon, title, description, size = "lg" }) {
    if (size === "sm") {
        return (
            <div className="rounded-lg border border-dashed border-border px-3 py-8 text-center">
                <p className="text-sm font-medium text-foreground">{title}</p>

                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {description}
                </p>
            </div>
        );
    }

    return (
        <div className="rounded-lg border border-dashed border-border bg-background px-6 py-16 text-center">
            <Icon className="mx-auto h-7 w-7 text-muted-foreground" />

            <h3 className="mt-4 text-base font-semibold text-foreground">{title}</h3>

            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
    );
}

function FeedbackDialog({ open, type, title, description, onClose }) {
    const isSuccess = type === "success";

    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (!nextOpen) {
                    onClose();
                }
            }}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <div
                        className={`mb-2 flex h-11 w-11 items-center justify-center rounded-full ${
                            isSuccess
                                ? "bg-primary/10 text-primary"
                                : "bg-amber-500/10 text-amber-600"
                        }`}
                    >
                        {isSuccess ? (
                            <CheckCircle2 className="h-6 w-6" />
                        ) : (
                            <AlertCircle className="h-6 w-6" />
                        )}
                    </div>

                    <DialogTitle>{title}</DialogTitle>

                    <DialogDescription className="leading-6">
                        {description}
                    </DialogDescription>
                </DialogHeader>

                <div className="flex justify-end pt-2">
                    <Button type="button" onClick={onClose}>
                        Okay
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

function getCertificationValue(certification) {
    return String(
        certification.certificationId ??
        certification.id ??
        certification.title ??
        certification.name ??
        "unknown-certification",
    );
}

function getCertificationTitle(certification) {
    if (!certification || typeof certification !== "object") {
        return "Selected certification";
    }

    return certification.title ?? certification.name ?? "Untitled Certification";
}

function getCertificationLessons(certification) {
    if (!certification) {
        return [];
    }

    return (certification.majorCategory ?? []).flatMap(
        (majorCategory, majorIndex) =>
            (majorCategory.middleCategory ?? []).flatMap(
                (middleCategory, middleIndex) =>
                    (middleCategory.lessons ?? []).map((lesson, lessonIndex) => ({
                        id: String(
                            lesson.lessonId ??
                            lesson.id ??
                            `${majorIndex}-${middleIndex}-${lessonIndex}`,
                        ),
                        numericId: lesson.lessonId ?? lesson.id ?? null,
                        majorId: majorCategory.majorCategoryId ?? majorCategory.id ?? null,
                        middleId: middleCategory.middleCategoryId ?? middleCategory.id ?? null,
                        name: lesson.name ?? lesson.title ?? "Untitled Lesson",
                        majorCategoryTitle: majorCategory.title ?? "Untitled Category",
                        middleCategoryTitle: middleCategory.title ?? "Untitled Category",
                    })),
            ),
    );
}

function getQuestionTypeLabel(questionType) {
    return questionTypeLabels[questionType] ?? questionType ?? "Unknown";
}

function getDifficultyLabel(difficulty) {
    return difficultyLabels[normalizeDifficulty(difficulty)] ?? difficulty ?? "Unknown";
}

function normalizeDifficulty(difficulty) {
    return String(difficulty ?? "").trim().toLowerCase();
}

// A saved bank question in the builder's draft shape, so it renders with the
// same question card as a new one. The list endpoint carries the stem, choices
// (text, key, explanation), type and difficulty; answer keys of other types
// (short answer, rubric, code, reference diagram) are not part of it and show
// empty.
function savedQuestionAsDraft(question) {
    const type = String(question.questionType ?? "MCQ").toUpperCase();
    const critical = String(question.criticalThinkingType ?? "").toUpperCase();
    const typeId =
        type === "CRITICAL_THINKING"
            ? (critical === "DIAGRAM" ? "DIAGRAM" : "PROGRAMMING")
            : questionTypes.some((item) => item.id === type) ? type : "MCQ";
    const template = questionTypes.find((item) => item.id === typeId);
    const choices = (question.choices ?? []).map((choice) => ({
        choiceText: choice.choiceText ?? "",
        image: null,
        explanation: choice.explanation ?? "",
        isCorrect: Boolean(choice.correct ?? choice.isCorrect),
    }));
    const correctIndex = choices.findIndex((choice) => choice.isCorrect);
    return {
        id: `saved-${question.questionId}`,
        typeId,
        data: {
            ...cloneQuestionData(template.data),
            question: question.questionText ?? "",
            difficulty: String(question.difficultyLevel ?? "average").toLowerCase(),
            explanation: question.explanation ?? "",
            ...(choices.length
                ? { choices, correctChoiceIndex: correctIndex >= 0 ? correctIndex : null }
                : {}),
            lessonId: question.lessonId ?? "",
        },
    };
}

const noop = () => {};

function ExistingLessonQuestions({ questions }) {
    const [open, setOpen] = useState(true);
    const drafts = useMemo(() => questions.map(savedQuestionAsDraft), [questions]);
    return (
        <div className="rounded-lg border border-border bg-muted/20">
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm font-semibold text-foreground"
            >
                <span>Already in the bank ({questions.length})</span>
                <span className="text-xs font-normal text-muted-foreground">{open ? "Hide" : "Show"}</span>
            </button>
            {open ? (
                // Read-only: a disabled fieldset locks every input and button in
                // the cards. Edit saved questions from All Questions.
                <fieldset disabled className="space-y-4 border-t border-border p-3 opacity-90">
                    <p className="text-xs text-muted-foreground">
                        Saved questions, shown read-only. Edit them from All Questions.
                    </p>
                    {drafts.map((draft, index) => (
                        <QuestionCardWrapper
                            key={draft.id}
                            question={draft}
                            index={index}
                            validationErrors={{}}
                            onRemove={noop}
                            onDataChange={noop}
                        />
                    ))}
                </fieldset>
            ) : null}
        </div>
    );
}

const QuestionCardWrapper = React.memo(function QuestionCardWrapper({
                                                                        question,
                                                                        index,
                                                                        validationErrors,
                                                                        onRemove,
                                                                        onDataChange,
                                                                    }) {
    const questionType = questionTypes.find(
        (item) => item.id === question.typeId,
    );

    if (!questionType) return null;

    const QuestionComponent = questionType.component;

    return (
        <QuestionComponent
            questionKey={question.id}
            questionNumber={index + 1}
            data={question.data}
            errors={validationErrors[question.id] ?? {}}
            onRemove={onRemove}
            onDataChange={onDataChange}
        />
    );
});

function QuestionBank({
    certificationId = null,
    embedded = false,
    initialTab = "all-questions",
    initialBuilderMode = "",
    focusTitle = "",
    focusNeeded = null,
    target = null,
}) {
    const navigate = useNavigate();
    const lockedCertificationId = certificationId ? String(certificationId) : "";
    const isLockedToCertification = Boolean(lockedCertificationId);

    const [activeTab, setActiveTab] = useState(initialTab);
    const [builderMode, setBuilderMode] = useState(initialBuilderMode);

    const [filterCertificationId, setFilterCertificationId] =
        useState(lockedCertificationId);

    const [filterLessonId, setFilterLessonId] = useState(ALL_FILTER_VALUE);

    const [filterQuestionType, setFilterQuestionType] =
        useState(ALL_FILTER_VALUE);

    const [filterDifficulty, setFilterDifficulty] = useState(ALL_FILTER_VALUE);





    const [questionPage, setQuestionPage] = useState(1);

    const [selectedCertificationId, setSelectedCertificationId] =
        useState(lockedCertificationId);

    const [selectedLesson, setSelectedLesson] = useState(null);

    const [lessonSearch, setLessonSearch] = useState("");
    // Opened from a publishing check ("question bank too small") for one
    // assessment: name it, and narrow the outline to its category when the
    // assessment is named after one.
    const [focus, setFocus] = useState(focusTitle);

    const [questions, setQuestions] = useState([]);

    const [validationErrors, setValidationErrors] = useState({});

    const [isSavingQuestions, setIsSavingQuestions] = useState(false);

    const [isQuestionFileGeneratorOpen, setIsQuestionFileGeneratorOpen] =
        useState(false);

    const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);


    const [isUpdatingQuestion, setIsUpdatingQuestion] = useState(false);

    const [feedbackDialog, setFeedbackDialog] = useState({
        open: false,
        type: "success",
        title: "",
        description: "",
    });

    const [questionDialog, setQuestionDialog] = useState({
        open: false,
        mode: "view",
        question: null,
    });

    const [questionForm, setQuestionForm] = useState(null);

    const {
        data: certifications = [],
        isPending,
        isError,
    } = useQuery({
        queryKey: ["admin-certifications", "question-bank-page"],
        queryFn: () => getAllCertifications(undefined, { summary: true }),
        staleTime: 5 * 60 * 1000,
    });


    const {
        data: allQuestions = [],
        isPending: isQuestionsPending,
        isError: isQuestionsError,
        refetch: refetchQuestions,
    } = useQuery({
        queryKey: ["questions", "certification", lockedCertificationId || null],
        queryFn: () =>
            getQuestions(
                undefined,
                lockedCertificationId ? Number(lockedCertificationId) : undefined,
            ),
    });

    const selectedCertification = useMemo(() => {
        return certifications.find(
            (certification) =>
                getCertificationValue(certification) === selectedCertificationId,
        );
    }, [certifications, selectedCertificationId]);

    const selectedFilterCertification = useMemo(() => {
        return certifications.find(
            (certification) =>
                getCertificationValue(certification) === filterCertificationId,
        );
    }, [certifications, filterCertificationId]);

    const filterLessons = useMemo(
        () => getCertificationLessons(selectedFilterCertification),
        [selectedFilterCertification],
    );

    const builderLessons = useMemo(
        () => getCertificationLessons(selectedCertification),
        [selectedCertification],
    );

    const filterLessonMap = useMemo(
        () =>
            new Map(
                filterLessons.map((lesson) => [
                    String(lesson.numericId ?? lesson.id),
                    lesson,
                ]),
            ),
        [filterLessons],
    );

    // Builder opened for ONE assessment (from the publishing checklist): no
    // course sidebar; the assessment's lessons are its whole world. An exam that
    // already exists is resolved to its scope from the exam itself.
    const targetExam = useQuery({
        queryKey: ["exam", "builder-target", target?.examId ?? null],
        queryFn: () => getExamById(target.examId),
        enabled: Boolean(target?.examId),
        staleTime: 60_000,
    });

    const scopeLessons = useMemo(() => {
        if (!target) return null;
        let type = String(target.type ?? "").toUpperCase();
        let scopeId = target.scopeId;
        const exam = targetExam.data;
        if (target.examId) {
            if (!exam) return [];
            if (exam.lessonId) [type, scopeId] = ["LESSON_QUIZ", exam.lessonId];
            else if (exam.middleCategoryId) [type, scopeId] = ["MIDDLE_EXAM", exam.middleCategoryId];
            else if (exam.majorCategoryId) [type, scopeId] = ["MAJOR_EXAM", exam.majorCategoryId];
            else type = "ALL";
        }
        const same = (a, b) => a != null && b != null && String(a) === String(b);
        if (type === "LESSON_QUIZ") return builderLessons.filter((lesson) => same(lesson.numericId, scopeId));
        if (type === "MIDDLE_EXAM") return builderLessons.filter((lesson) => same(lesson.middleId, scopeId));
        if (type === "MAJOR_EXAM") return builderLessons.filter((lesson) => same(lesson.majorId, scopeId));
        return builderLessons;
    }, [target, targetExam.data, builderLessons]);

    function chooseTargetLesson(lessonId) {
        const lesson = (scopeLessons ?? []).find((item) => String(item.id) === String(lessonId));
        if (!lesson) return;
        // Drafts keep the lesson they were added under, so switching here only
        // changes where the NEXT new question goes.
        setSelectedLesson({
            id: lesson.id,
            name: lesson.name,
            majorCategoryTitle: lesson.majorCategoryTitle,
            middleCategoryTitle: lesson.middleCategoryTitle,
        });
    }

    // Lessons a card may choose from: the assessment's scope when building for
    // one, otherwise the whole certification.
    const pickableLessons = scopeLessons ?? builderLessons;

    useEffect(() => {
        if (!pickableLessons.length) return;
        if (selectedLesson && pickableLessons.some((lesson) => String(lesson.id) === String(selectedLesson.id))) return;
        const first = pickableLessons[0];
        setSelectedLesson({
            id: first.id,
            name: first.name,
            majorCategoryTitle: first.majorCategoryTitle,
            middleCategoryTitle: first.middleCategoryTitle,
        });
    }, [pickableLessons, selectedLesson]);

    // Questions already in the bank for the lesson open in the builder, so an
    // admin topping up a scope sees what is there before adding more.
    const existingLessonQuestions = useMemo(() => {
        if (scopeLessons) {
            const ids = new Set(
                scopeLessons.flatMap((lesson) => [lesson.id, lesson.numericId]).filter((v) => v != null).map(String),
            );
            return allQuestions.filter(
                (question) => question.parentQuestionId == null && ids.has(String(question.lessonId ?? "")),
            );
        }
        if (!selectedLesson) return [];
        const lesson = builderLessons.find(
            (item) => String(item.id) === String(selectedLesson.id)
                || String(item.numericId) === String(selectedLesson.id),
        );
        const ids = new Set(
            [selectedLesson.id, lesson?.id, lesson?.numericId]
                .filter((value) => value != null)
                .map(String),
        );
        return allQuestions.filter(
            (question) => question.parentQuestionId == null && ids.has(String(question.lessonId ?? "")),
        );
    }, [allQuestions, builderLessons, selectedLesson, scopeLessons]);

    const filteredQuestions = useMemo(() => {
        if (!selectedFilterCertification) {
            return [];
        }

        const allowedLessonIds = new Set(
            filterLessons.map((lesson) => String(lesson.numericId ?? lesson.id)),
        );






        return allQuestions.filter((question) => {
            // Sub-questions are shown inside their parent, not as their own rows.
            if (question.parentQuestionId != null) {
                return false;
            }

            const questionLessonId = String(question.lessonId ?? "");

            if (!allowedLessonIds.has(questionLessonId)) {
                return false;
            }

            if (
                filterLessonId !== ALL_FILTER_VALUE &&
                questionLessonId !== filterLessonId
            ) {
                return false;
            }

            if (!matchesQuestionTypeFilter(question, filterQuestionType)) {
                return false;
            }

            if (
                filterDifficulty !== ALL_FILTER_VALUE &&
                normalizeDifficulty(question.difficultyLevel) !== filterDifficulty
            ) {
                return false;
            }





            return true;
        });
    }, [
        allQuestions,
        filterDifficulty,
        filterLessonId,
        filterLessons,
        filterQuestionType,
        selectedFilterCertification,
    ]);

    const subQuestionsByParent = useMemo(() => {
        const byParent = new Map();
        for (const question of allQuestions) {
            if (question.parentQuestionId == null) continue;
            const siblings = byParent.get(question.parentQuestionId) ?? [];
            siblings.push(question);
            byParent.set(question.parentQuestionId, siblings);
        }
        for (const siblings of byParent.values()) {
            siblings.sort((a, b) => a.questionId - b.questionId);
        }
        return byParent;
    }, [allQuestions]);

    const viewedSubQuestions = questionDialog.open
        ? subQuestionsByParent.get(questionDialog.question?.questionId) ?? []
        : [];
    const [subQuestionAnswers, setSubQuestionAnswers] = useState({});

    useEffect(() => {
        const missing = viewedSubQuestions.filter(
            (subQuestion) => !(subQuestion.questionId in subQuestionAnswers),
        );
        if (missing.length === 0) return;
        let cancelled = false;
        Promise.all(
            missing.map((subQuestion) =>
                getTextQuestionConfigByQuestion(subQuestion.questionId)
                    .then((config) => [subQuestion.questionId, config?.correctAnswer ?? ""])
                    .catch(() => [subQuestion.questionId, null]),
            ),
        ).then((entries) => {
            if (!cancelled) {
                setSubQuestionAnswers((current) => ({ ...current, ...Object.fromEntries(entries) }));
            }
        });
        return () => {
            cancelled = true;
        };
    }, [questionDialog.open, questionDialog.question?.questionId]);

    const questionPageCount = Math.max(
        1,
        Math.ceil(filteredQuestions.length / PAGE_SIZE),
    );

    const paginatedQuestions = useMemo(() => {
        const startIndex = (questionPage - 1) * PAGE_SIZE;
        return filteredQuestions.slice(startIndex, startIndex + PAGE_SIZE);
    }, [filteredQuestions, questionPage]);

    const normalizedLessonSearch = lessonSearch.trim().toLowerCase();

    const focusMajorTitle = useMemo(() => {
        const wanted = focus.trim().toLowerCase();
        if (!wanted || !selectedCertification) return null;
        const match = (selectedCertification.majorCategory ?? [])
            .map((major) => major.title ?? "")
            .filter((title) => title && wanted.includes(title.toLowerCase()))
            .sort((a, b) => b.length - a.length)[0];
        return match ?? null;
    }, [focus, selectedCertification]);

    const visibleStructure = useMemo(() => {
        if (!selectedCertification) {
            return [];
        }

        return (selectedCertification.majorCategory ?? [])
            .filter((majorCategory) => !focusMajorTitle || majorCategory.title === focusMajorTitle)
            .map((majorCategory, majorIndex) => ({
                ...majorCategory,
                key: `major-${majorIndex}`,
                visibleMiddleCategories: (majorCategory.middleCategory ?? [])
                    .map((middleCategory, middleIndex) => ({
                        ...middleCategory,
                        key: `middle-${majorIndex}-${middleIndex}`,
                        visibleLessons: (middleCategory.lessons ?? []).filter((lesson) =>
                            (lesson.name ?? lesson.title ?? "")
                                .toLowerCase()
                                .includes(normalizedLessonSearch),
                        ),
                    }))
                    .filter((middleCategory) => middleCategory.visibleLessons.length > 0),
            }))
            .filter(
                (majorCategory) => majorCategory.visibleMiddleCategories.length > 0,
            );
    }, [selectedCertification, normalizedLessonSearch, focusMajorTitle]);

    const hasMatchingLesson = visibleStructure.length > 0;

    const validationTimerRef = useRef(null);

    useEffect(() => {
        cancelIdleWork(validationTimerRef.current);

        validationTimerRef.current = scheduleIdleWork(() => {
            setValidationErrors((currentErrors) => {
                if (Object.keys(currentErrors).length === 0) {
                    return currentErrors;
                }

                const nextErrors = {};

                questions.forEach((question) => {
                    if (!currentErrors[question.id]) {
                        return;
                    }

                    const errors = validateQuestionData(question.typeId, question.data);

                    if (Object.keys(errors).length > 0) {
                        nextErrors[question.id] = errors;
                    }
                });

                return nextErrors;
            });
        }, 350);

        return () => {
            cancelIdleWork(validationTimerRef.current);
        };
    }, [questions]);

    useEffect(() => {
        if (!isLockedToCertification) {
            return;
        }

        setFilterCertificationId(lockedCertificationId);
        setSelectedCertificationId(lockedCertificationId);
    }, [isLockedToCertification, lockedCertificationId]);

    useEffect(() => {
        setFilterLessonId(ALL_FILTER_VALUE);
        setFilterQuestionType(ALL_FILTER_VALUE);
        setFilterDifficulty(ALL_FILTER_VALUE);




        setQuestionPage(1);
    }, [filterCertificationId]);

    useEffect(() => {
        setQuestionPage(1);
    }, [filterDifficulty, filterLessonId, filterQuestionType]);

    useEffect(() => {
        setQuestionPage((currentPage) => Math.min(currentPage, questionPageCount));
    }, [questionPageCount]);

    function showFeedbackDialog({ type = "success", title, description }) {
        setFeedbackDialog({
            open: true,
            type,
            title,
            description,
        });
    }

    function closeFeedbackDialog() {
        setFeedbackDialog((currentDialog) => ({
            ...currentDialog,
            open: false,
        }));
    }

    function openQuestionDialog(question, mode) {
        setQuestionDialog({
            open: true,
            mode,
            question,
        });
        setQuestionForm({
            questionId: question.questionId,
            parentQuestionId: question.parentQuestionId ?? null,
            questionType: question.questionType ?? "MCQ",
            difficultyLevel: normalizeDifficulty(question.difficultyLevel) || "average",
            questionText: question.questionText ?? "",
            imageKey: question.imageKey ?? null,
            lessonId: String(question.lessonId ?? ""),
        });
    }

    function closeQuestionDialog() {
        setQuestionDialog((currentDialog) => ({
            ...currentDialog,
            open: false,
        }));
    }

    function setQuestionFormField(field, value) {
        setQuestionForm((currentForm) => ({
            ...currentForm,
            [field]: value,
        }));
    }

    async function handleUpdateSavedQuestion() {
        if (!questionForm?.questionId || isUpdatingQuestion) {
            return;
        }

        if (isBlank(questionForm.questionText)) {
            showFeedbackDialog({
                type: "warning",
                title: "Question Required",
                description: "Enter a question prompt before saving.",
            });
            return;
        }

        if (!questionForm.lessonId) {
            showFeedbackDialog({
                type: "warning",
                title: "Lesson Required",
                description: "Select a lesson before saving.",
            });
            return;
        }

        try {
            setIsUpdatingQuestion(true);

            await updateQuestion(questionForm.questionId, {
                parentQuestionId: questionForm.parentQuestionId,
                questionType: questionForm.questionType,
                difficultyLevel: normalizeDifficulty(questionDialog.question?.difficultyLevel) === questionForm.difficultyLevel
                    ? questionDialog.question.difficultyLevel
                    : questionForm.difficultyLevel,
                questionText: questionForm.questionText,
                imageKey: questionForm.imageKey,
                lessonId: Number(questionForm.lessonId),
            });

            await refetchQuestions();
            closeQuestionDialog();

            showFeedbackDialog({
                type: "success",
                title: "Question Updated",
                description: "The question details were saved.",
            });
        } catch (error) {
            showFeedbackDialog({
                type: "warning",
                title: "Update Failed",
                description:
                    error.response?.data?.message ??
                    "The question could not be updated. Please try again.",
            });
        } finally {
            setIsUpdatingQuestion(false);
        }
    }

    async function handleDeleteSavedQuestion(question) {
        const confirmed = window.confirm(
            "Delete this question? This action cannot be undone.",
        );

        if (!confirmed) {
            return;
        }

        try {
            await deleteQuestion(question.questionId);
            await refetchQuestions();
            showFeedbackDialog({
                type: "success",
                title: "Question Deleted",
                description: "The question was removed from the bank.",
            });
        } catch (error) {
            showFeedbackDialog({
                type: "warning",
                title: "Delete Failed",
                description:
                    error.response?.data?.message ??
                    "The question could not be deleted. It may already be used by an exam or learner answer.",
            });
        }
    }

    function handleBuilderCertificationChange(value) {
        const isChangingCertification =
            selectedCertificationId && selectedCertificationId !== value;

        if (isChangingCertification && questions.length > 0) {
            showFeedbackDialog({
                type: "warning",
                title: "Unsaved Questions",
                description:
                    "Save or remove the current questions before changing certifications.",
            });

            return;
        }

        setSelectedCertificationId(value);
        setSelectedLesson(null);
        setLessonSearch("");
        setQuestions([]);
        setValidationErrors({});
    }

    function handleLessonSelect({
                                    lesson,
                                    lessonId,
                                    majorCategoryTitle,
                                    middleCategoryTitle,
                                }) {
        if (selectedLesson?.id === lessonId) {
            return true;
        }

        const isChangingLesson = selectedLesson && selectedLesson.id !== lessonId;

        if (isChangingLesson && questions.length > 0) {
            showFeedbackDialog({
                type: "warning",
                title: "Unsaved Questions",
                description:
                    "Save or remove the current questions before selecting another lesson.",
            });

            return false;
        }

        setSelectedLesson({
            id: lessonId,
            name: lesson.name ?? lesson.title ?? "Untitled Lesson",
            majorCategoryTitle,
            middleCategoryTitle,
        });

        setQuestions([]);
        setValidationErrors({});
        return true;
    }

    function scrollToDraft(questionId) {
        document
            .getElementById(`draft-question-${questionId}`)
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function addQuestion(questionType) {
        const newQuestionId = createLocalId();
        // Wait for the new card to render, then bring it into view.
        window.setTimeout(() => scrollToDraft(newQuestionId), 50);
        setQuestions((previousQuestions) => [
            ...previousQuestions,
            {
                id: newQuestionId,
                typeId: questionType.id,
                questionTypeName: questionType.title,
                data: {
                    ...cloneQuestionData(questionType.data),
                    lessonId:
                        previousQuestions[previousQuestions.length - 1]?.data?.lessonId ??
                        selectedLesson?.id ??
                        "",
                },
            },
        ]);
    }

    function updateQuestionData(questionId, updater) {
        setQuestions((previousQuestions) =>
            previousQuestions.map((question) => {
                if (question.id !== questionId) {
                    return question;
                }

                return {
                    ...question,
                    data:
                        typeof updater === "function" ? updater(question.data) : updater,
                };
            }),
        );
    }

    function removeQuestion(questionId) {
        setQuestions((previousQuestions) =>
            previousQuestions.filter((question) => question.id !== questionId),
        );

        setValidationErrors((currentErrors) => {
            const nextErrors = { ...currentErrors };
            delete nextErrors[questionId];
            return nextErrors;
        });
    }

    // Clears the unsaved drafts only; questions already saved to the bank are untouched.
    function removeAllQuestions() {
        if (questions.length === 0) return;
        const count = questions.length;
        if (!window.confirm(`Remove all ${count} unsaved question${count === 1 ? "" : "s"}? This can't be undone.`)) return;
        setQuestions([]);
        setValidationErrors({});
    }

    const importCertificationId =
        lockedCertificationId || selectedCertification?.certificationId || "";

    const submitQuestions = async () => {
        const certificationId = selectedCertification?.certificationId ?? null;
        let savedCount = 0;
        for (const [draftIndex, draft] of questions.entries()) {
            const question = { ...draft, data: await withUploadedImages(draft.data) };
            const lessonId = question.data.lessonId || selectedLesson?.id;
            if (!lessonId) {
                throw new Error(`Question ${draftIndex + 1} needs a lesson before it can be saved.`);
            }

            // A question is several requests (question, then choices / answer key /
            // sub-questions). If any later one fails, delete the root so no
            // half-saved question is left in the bank.
            let rootQuestionId = null;
            const saveRootQuestion = async (payload) => {
                const saved = await saveQuestion({
                    ...payload,
                    explanation: question.data.explanation?.trim() || null,
                });
                rootQuestionId = saved?.questionId ?? null;
                if (!rootQuestionId) throw new Error("The server did not return the new question's id.");
                return saved;
            };

            try {
            switch (question.typeId) {
                case "MCQ":
                case "MULTIPLE_ANSWER": {
                    const savedMCQ = await saveRootQuestion({
                        questionType: question.data.questionType,
                        difficultyLevel: question.data.difficulty,
                        questionText: question.data.question,
                        imageKey: question.data.imageKey ?? null,
                        lessonId: Number(lessonId),
                        certificationId,
                    });

                    const correctIndex = question.data.correctChoiceIndex;
                    for (const [choiceIndex, choice] of question.data.choices.entries()) {
                        await saveChoices({
                            questionId: savedMCQ.questionId,
                            choiceText: choice.choiceText ?? "",
                            imageKey: choice.imageKey ?? null,
                            // The radio selection is what validation checked, so it decides.
                            correct: correctIndex != null
                                ? choiceIndex === correctIndex
                                : Boolean(choice.isCorrect),
                            explanation: choice.explanation,
                        });
                    }
                    break;
                }
                case "SHORT_ANSWER": {
                    const savedShortAnswer = await saveRootQuestion({
                        questionType: question.data.questionType,
                        difficultyLevel: question.data.difficulty,
                        questionText: question.data.question,
                        imageKey: question.data.imageKey ?? null,
                        lessonId: Number(lessonId),
                        certificationId,
                    });
                    await saveTextQuestion({
                        questionId: savedShortAnswer.questionId,
                        correctAnswer: question.data.correctAnswer,
                        checkingMethod: question.data.checkingMethod,
                        acceptedVariations: Array.isArray(question.data.acceptedVariations)
                            ? question.data.acceptedVariations
                            : null,
                    });
                    break;
                }
                case "FILL_IN_BLANK": {
                    const blanks = question.data.blanks ?? [];
                    const savedPassage = await saveRootQuestion({
                        questionType: "SHORT_ANSWER",
                        difficultyLevel: question.data.difficulty,
                        questionText: composeBlankPassage(question.data),
                        imageKey: question.data.imageKey ?? null,
                        lessonId: Number(lessonId),
                        certificationId,
                    });
                    // The parent's key is shown on the result page as the full answer.
                    await saveTextQuestion({
                        questionId: savedPassage.questionId,
                        correctAnswer: blanks
                            .map((blank, index) => `${blankLabel(index)} ${blank.term.trim()}`)
                            .join("; "),
                        checkingMethod: "EXACT_MATCH",
                    });
                    for (const [index, blank] of blanks.entries()) {
                        const savedBlank = await saveQuestion({
                            parentQuestionId: savedPassage.questionId,
                            questionType: "SHORT_ANSWER",
                            difficultyLevel: question.data.difficulty,
                            questionText: blankLabel(index),
                            lessonId: Number(lessonId),
                            certificationId,
                        });
                        const variations = splitTerms(blank.variations);
                        await saveTextQuestion({
                            questionId: savedBlank.questionId,
                            correctAnswer: blank.term.trim(),
                            checkingMethod: "EXACT_MATCH",
                            acceptedVariations: variations.length ? variations : null,
                        });
                    }
                    break;
                }
                case "PROBLEM_SOLVING":
                case "DESCRIPTIVE": {
                    const savedDescriptive = await saveRootQuestion({
                        questionType: question.data.questionType,
                        difficultyLevel: question.data.difficulty,
                        questionText: question.data.question,
                        imageKey: question.data.imageKey ?? null,
                        lessonId: Number(lessonId),
                        certificationId,
                    });
                    await saveTextQuestion({
                        questionId: savedDescriptive.questionId,
                        correctAnswer: question.data.rubricBasedAnswer,
                        checkingMethod: question.data.checkingMethod,
                    });
                    break;
                }
                case "PROGRAMMING": {
                    const savedProgramming = await saveRootQuestion({
                        questionType: "CRITICAL_THINKING",
                        difficultyLevel: question.data.difficulty,
                        questionText: question.data.question,
                        imageKey: question.data.imageKey ?? null,
                        lessonId: Number(lessonId),
                        certificationId,
                    });
                    await saveProgrammingQuestion({
                        questionId: savedProgramming.questionId,
                        starterCode: question.data.starterCode,
                        expectedOutput: question.data.expectedOutput,
                    });

                    for (const subQuestion of question.data.subQuestions ?? []) {
                        const savedSub = await saveQuestion({
                            parentQuestionId: savedProgramming.questionId,
                            questionType: "CRITICAL_THINKING",
                            difficultyLevel: question.data.difficulty,
                            questionText: subQuestion.question,
                            lessonId: Number(lessonId),
                            certificationId,
                        });
                        await saveTextQuestion({
                            questionId: savedSub.questionId,
                            correctAnswer: subQuestion.correctAnswer,
                            checkingMethod: "AI_SEMANTIC",
                        });
                    }
                    break;
                }
                case "DIAGRAM": {
                    const savedDiagram = await saveRootQuestion({
                        questionType: "CRITICAL_THINKING",
                        difficultyLevel: question.data.difficulty,
                        questionText: question.data.question,
                        imageKey: question.data.imageKey ?? null,
                        lessonId: Number(lessonId),
                        certificationId,
                    });
                    await saveDiagramQuestion({
                        questionId: savedDiagram.questionId,
                        diagramType: question.data.diagramType,
                        instructions: question.data.instructions,
                        referenceDiagramXml: question.data.referenceDiagramXml,
                        referenceDiagramJson: JSON.stringify({
                            nodes: question.data.referenceDiagramNodes,
                            edges: question.data.referenceDiagramEdges,
                        }),
                    });

                    for (const subQuestion of question.data.subQuestions ?? []) {
                        const savedSub = await saveQuestion({
                            parentQuestionId: savedDiagram.questionId,
                            questionType: "CRITICAL_THINKING",
                            difficultyLevel: question.data.difficulty,
                            questionText: subQuestion.question,
                            lessonId: Number(lessonId),
                            certificationId,
                        });
                        await saveTextQuestion({
                            questionId: savedSub.questionId,
                            correctAnswer: subQuestion.correctAnswer,
                            checkingMethod: "AI_SEMANTIC",
                        });
                    }
                    break;
                }
            }
            } catch (error) {
                if (rootQuestionId) {
                    await deleteQuestion(rootQuestionId).catch(() => {});
                }
                const failure = new Error(
                    `Question ${draftIndex + 1} (${question.typeId.replace("_", " ").toLowerCase()}) was not saved: ${getBackendErrorMessage(error, "unknown error")}`,
                );
                failure.savedCount = savedCount;
                throw failure;
            }

            // Saved in full: drop it from the builder so a retry after a later
            // failure cannot save it a second time.
            savedCount += 1;
            removeQuestion(draft.id);
        }
        return savedCount;
    };

    async function handleGenerateQuestionsFromFiles(selectedDocuments, generationOptions, sources = []) {
        if (!selectedCertification) {
            throw new Error(
                "Please select a certification before generating questions.",
            );
        }

        const certificationId =
            selectedCertification.certificationId ?? selectedCertification.id;

        try {
            setIsGeneratingQuestions(true);

            const generationResponse = await generateQuestionsFromFiles(
                certificationId,
                selectedDocuments,
                generationOptions.questionType === "AUTO"
                    ? null
                    : { [generationOptions.questionType]: generationOptions.total },
                {
                    sources,
                    targetQuestionCount: generationOptions.total,
                    additionalInstructions: `
You are REBYU's Certification-Aware Question Bank Generation AI.

Before generating questions, analyze the selected certification and determine the correct exam style.

SELECTED CERTIFICATION:
- Name: ${getCertificationTitle(selectedCertification)}
- Description: ${selectedCertification?.description ?? "No description provided"}
- Department: ${selectedCertification?.department ?? "No department provided"}

CERTIFICATION-AWARE RULES:
1. Identify what the certification is about.
2. Determine appropriate question types based on the certification style.
3. Do not blindly generate every question type.
4. Generate only question types that match the certification and are supported by the uploaded file, certification content, or lesson/module content.
5. Every question must be based only on the uploaded files, certification content, or lesson/module content.
6. Do not invent topics that are not found in the uploaded/source content.

PROFESSIONAL EXAM STYLE:
- Write concise, technical questions for IT professionals and aspiring IT professionals.
- Match official TOPCIT/PhilNITS-style wording: calculations, binary and logic operations, algorithms, code or SQL interpretation, data structures, databases, operating systems, networks, architecture, standards, and precise "Which of the following" questions.
- Do not force every item into a workplace scenario.
- Do not repeatedly start with "A company", "An institution", "An institution", "A team", "A developer", or a person's name.
- Do not add fictional clients, deadlines, incidents, or business stories unless those facts are necessary to solve the technical problem.
- Scenarios are allowed only when technically useful. Prefer direct, objective exam stems and mature professional language.
- Questions must test certification-level knowledge or reasoning, not childish trivia or high-school-style filler.

CERTIFICATION-SPECIFIC RULES:
- If the certification is TOPCIT:
  TOPCIT measures practical knowledge and real-world problem-solving ability.
  TOPCIT has 75 questions across these official categories:
  - Multiple Choice: 30%
  - Descriptive: 21%
  - Performance: 25%
  - Integrated Performance: 24%
  For the TOPCIT question bank, use SHORT_ANSWER for factual recall with a single expected answer. Use DESCRIPTIVE for responses that require explanation, reasoning, or comparison.
  Map TOPCIT Multiple Choice to MCQ.
  Map TOPCIT Descriptive to DESCRIPTIVE.
  Map TOPCIT Performance to PROGRAMMING and/or DIAGRAM only when the source supports coding, SQL, algorithms, activity diagrams, class diagrams, component diagrams, ER diagrams, flowcharts, sequence diagrams, UI design, use case diagrams, architecture, database design, system design, or implementation tasks.
  Map TOPCIT Integrated Performance to complex DESCRIPTIVE, PROGRAMMING, or DIAGRAM tasks only when the source supports cross-topic problem-solving.
  For TOPCIT, approximate the official distribution across the generated target. If a performance type is unsupported by the source, redistribute those questions to MCQ and DESCRIPTIVE rather than inventing unsupported performance tasks.

- If the certification is PhilNITS IT Passport, IT Passport, or IP:
  Generate MCQ questions only.
  Do not generate SHORT_ANSWER, DESCRIPTIVE, PROGRAMMING, or DIAGRAM questions.

- If the certification is PhilNITS FE, FE Exam, or Fundamental Information Technology Engineer:
  Generate MCQ questions only.
  Even if the topic is programming-related, convert it into MCQ format unless the admin explicitly allows performance-based practice.

- For other certifications:
  Analyze the certification name, description, and uploaded/source content first.
  Then choose only the question types that match the certification style and source material.

QUESTION TYPE RULES:
- MCQ: Use for concepts, definitions, processes, laws, calculations, terminology, scenarios, and exam-style review questions. Return exactly 4 choices, exactly 1 correct choice, correctChoiceIndex, explanation, difficulty, and lesson.
- SHORT_ANSWER: Use for a single unambiguous factual answer when the certification permits written responses. Examples include a term, acronym expansion, name, date, or one-phrase answer. A stem like "Which term describes data processed into a meaningful form?" asks for one term even though it contains the word "describes". Return a non-blank correctAnswer, checkingMethod EXACT_MATCH, explanation, difficulty, and lesson. Include accepted variations when the canonical draft fields support them.
- DESCRIPTIVE: Generate only when the certification allows explanation-based answers. Return a non-blank rubricBasedAnswer, checkingMethod AI_SEMANTIC, difficulty, and lesson.
- PROBLEM_SOLVING: Use when the answer is worked out rather than explained -- a quantity, an expression, an equation, a balanced reaction. State every value the work needs in the question, and say what is asked for, including the unit and any rounding. Write quantities as maths, between \( and \): \(I = \pu{3 A}\), not "3 amps". Return a non-blank rubricBasedAnswer holding the FULL worked solution -- each step as an equation, then the final answer with its unit -- because that is what the examiner awards method marks against. Never put only the final number there. checkingMethod AI_SEMANTIC, plus difficulty and lesson.
- A problem with answer options is an MCQ, not PROBLEM_SOLVING: write the problem as the stem and make each wrong choice the quantity a specific plausible slip produces (a dropped factor, the wrong unit, an inverted ratio), naming that slip in the choice's explanation.
- PROGRAMMING: Generate only when BOTH conditions are true: the certification allows programming/performance-based questions, and the source contains code, algorithms, SQL/query writing, debugging, implementation tasks, or programming logic. Return starterCode when useful and expectedOutput: exactly what a correct program prints (the program reads no input).
- DIAGRAM: Generate only when BOTH conditions are true: the certification allows diagram/performance-based questions, and the source contains workflows, activity diagrams, class diagrams, component diagrams, ER diagrams, flowcharts, sequence diagrams, UI designs, use case diagrams, database/schema design, architecture, network diagrams, or process modeling material. Return the diagram type, instructions, authoring notes, difficulty, and lesson using the canonical draft fields. Include valid reference_diagram_xml with the labeled elements and connections the grader should check.

Before returning each draft, check that the requested learner action, question type, answer format, and grading data agree. A prompt asking learners to draw an ERD must use DIAGRAM with diagramType ERD and specify the entities and relationships to model. A prompt asking learners to write or implement code must use PROGRAMMING and give enough data to determine the expected output. A prompt asking learners to interpret shown code may use MCQ or a written format according to the requested response. Put prose explanations in DESCRIPTIVE, worked calculations in PROBLEM_SOLVING, and single factual responses in SHORT_ANSWER. If an item conflicts with the requested type or lacks its grading data, rewrite it or omit it and include a warning.

QUANTITY RULES:
- Generate exactly ${generationOptions.total} high-quality draft questions when the source content can support it.
- Required difficulty distribution: ${generationOptions.easy} EASY, ${generationOptions.average} AVERAGE, and ${generationOptions.hard} HARD.
- Required question type: ${generationOptions.questionType === "AUTO" ? "Choose a suitable mix based on the certification and source." : generationOptions.questionType}.
- Do not stop after a small sample. Produce a full batch for each backend request.
- ${generationOptions.questionType === "AUTO" ? "Use varied supported question types when the certification style and source content support them." : `Generate only ${generationOptions.questionType} questions.`}
- If the certification is MCQ-only, generate MCQ questions only.
- If the source content is not enough to create ${generationOptions.total} high-quality questions, generate the maximum valid number and include a warning.
- Do not create duplicate or near-duplicate questions.

OUTPUT RULES:
- Follow the backend's canonical question draft fields exactly.
- Return valid JSON only.
- Do not include markdown.
- Do not include explanations outside JSON.
                    `.trim(),
                },
            );

            setIsQuestionFileGeneratorOpen(false);

            showFeedbackDialog({
                type: "success",
                title: "Question generation started",
                description:
                    "Generating questions in the background — you'll get a notification here when they're ready to review.",
            });
        } finally {
            setIsGeneratingQuestions(false);
        }
    }

    async function handleSave() {
        if (isSavingQuestions) {
            return;
        }

        const nextValidationErrors = {};

        questions.forEach((question) => {
            const errors = validateQuestionData(question.typeId, question.data);

            if (Object.keys(errors).length > 0) {
                nextValidationErrors[question.id] = errors;
            }
        });

        setValidationErrors(nextValidationErrors);

        if (Object.keys(nextValidationErrors).length > 0) {
            window.setTimeout(() => {
                document
                    .querySelector('[data-question-invalid="true"]')
                    ?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                    });
            }, 0);

            return;
        }

        try {
            setIsSavingQuestions(true);
            const savedCount = await submitQuestions();
            await refetchQuestions();
            setQuestions([]);
            setValidationErrors({});
            showFeedbackDialog({
                type: "success",
                title: "Questions Saved",
                description: `${savedCount} question${
                    savedCount === 1 ? "" : "s"
                } saved successfully.`,
            });
        } catch (error) {
            const savedBefore = error?.savedCount ?? 0;
            if (savedBefore > 0) {
                await refetchQuestions();
            }
            showFeedbackDialog({
                type: "warning",
                title: "Save Failed",
                description: `${
                    savedBefore > 0
                        ? `${savedBefore} question${savedBefore === 1 ? " was" : "s were"} saved and removed from the builder. `
                        : ""
                }${error?.message || "An error occurred while saving the questions."} Fix it and press Save again.`,
            });
        } finally {
            setIsSavingQuestions(false);
        }
    }

    return (
        <BuilderLessonsContext.Provider value={pickableLessons}>
        <section
            className={
                embedded
                    ? "flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border/80 bg-muted/20 py-0 md:h-[calc(100dvh-12rem)]"
                    : "flex min-h-0 flex-1 flex-col bg-muted/20 py-0 md:overflow-hidden"
            }
        >
            <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="flex min-h-0 flex-1 flex-col"
            >
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-background/95 px-3 py-2 backdrop-blur sm:px-5">
                    <TabsList className="h-10 w-fit gap-1 rounded-lg bg-muted/70 p-1">
                        <TabsTrigger
                            value="all-questions"
                            className="h-8 rounded-md px-3 text-muted-foreground data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                        >
                            <ListChecks className="mr-2 h-4 w-4" />
                            All Questions
                        </TabsTrigger>

                        <TabsTrigger
                            value="question-builder"
                            className="h-8 rounded-md px-3 text-muted-foreground data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                            onClick={() => {
                                if (builderMode === "") setBuilderMode("manual");
                            }}
                        >
                            <BookOpen className="mr-2 h-4 w-4" />
                            Question Builder
                        </TabsTrigger>
                    </TabsList>

                    {activeTab === "question-builder" && builderMode !== "" && (
                        <div className="flex min-w-0 flex-wrap items-center gap-2 py-1.5">
                            {builderMode === "generate" && (
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={
                                        !selectedCertification ||
                                        isSavingQuestions ||
                                        isGeneratingQuestions
                                    }
                                    onClick={() => setIsQuestionFileGeneratorOpen(true)}
                                >
                                    <UploadIcon className="mr-2 h-4 w-4" />
                                    Generate Questions
                                </Button>
                            )}

                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!importCertificationId}
                                title={importCertificationId ? "Import questions from exam paper PDFs" : "Choose a certification first"}
                                onClick={() => navigate(`/admin/certification/${importCertificationId}/question-bank/import`)}
                            >
                                <UploadIcon className="mr-2 h-4 w-4" />
                                Upload PDF
                            </Button>

                            <Button
                                type="button"
                                size="sm"
                                disabled={
                                    isSavingQuestions || !selectedLesson || questions.length === 0
                                }
                                onClick={handleSave}
                            >
                                {isSavingQuestions ? "Saving..." : "Save"}
                            </Button>
                        </div>
                    )}
                </div>

                <TabsContent
                    value="all-questions"
                    className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden py-3 data-[state=inactive]:hidden"
                >
                    <div
                        className={
                            embedded
                                ? "mx-auto flex min-h-0 w-full max-w-[1800px] flex-1 flex-col gap-3 px-3 sm:px-5"
                                : "flex min-h-0 w-full flex-1 flex-col gap-3 px-4 sm:px-6"
                        }
                    >
                        <div className="flex shrink-0 flex-col gap-2">
                                <div className="sr-only">
                                    <h3>Refine your library</h3>
                                </div>

                                <div className="flex flex-wrap items-end gap-2">
                                    {!isLockedToCertification && (
                                        <Select
                                            value={filterCertificationId}
                                            onValueChange={setFilterCertificationId}
                                            disabled={isPending}
                                        >
                                            <SelectTrigger className="h-9 w-full min-w-[180px] max-w-[280px] rounded-lg bg-background px-3 text-sm [&>span]:truncate">
                                                <SelectValue placeholder="Certification" />
                                            </SelectTrigger>

                                            <SelectContent
                                                position="popper"
                                                align="start"
                                                sideOffset={6}
                                                className="max-h-72 w-[min(440px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1"
                                            >
                                                <SelectGroup>
                                                    {certifications.map((certification, index) => (
                                                        <SelectItem
                                                            key={
                                                                certification.certificationId ??
                                                                certification.id ??
                                                                index
                                                            }
                                                            value={getCertificationValue(certification)}
                                                            title={getCertificationTitle(certification)}
                                                            className="h-auto min-h-10 whitespace-normal py-2 pr-8 text-sm leading-5"
                                                        >
                                                            {getCertificationTitle(certification)}
                                                        </SelectItem>
                                                    ))}
                                                </SelectGroup>
                                            </SelectContent>
                                        </Select>
                                    )}

                                        <Select
                                            value={filterLessonId}
                                            onValueChange={setFilterLessonId}
                                            disabled={
                                                !selectedFilterCertification ||
                                                filterLessons.length === 0
                                            }
                                        >
                                            <SelectTrigger className="h-9 w-full min-w-[160px] max-w-[260px] rounded-lg bg-background px-3 text-sm [&>span]:truncate">
                                                <SelectValue placeholder="All lessons" />
                                            </SelectTrigger>

                                            <SelectContent
                                                position="popper"
                                                align="start"
                                                sideOffset={6}
                                                className="max-h-72 w-[min(400px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1"
                                            >
                                                <SelectItem
                                                    value={ALL_FILTER_VALUE}
                                                    className="min-h-10"
                                                >
                                                    All lessons
                                                </SelectItem>

                                                {filterLessons.map((lesson) => (
                                                    <SelectItem
                                                        key={lesson.id}
                                                        value={String(lesson.numericId ?? lesson.id)}
                                                        title={lesson.name}
                                                        className="h-auto min-h-10 whitespace-normal py-2 pr-8 text-sm leading-5"
                                                    >
                                                        {lesson.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>

                                        <Select
                                            value={filterQuestionType}
                                            onValueChange={setFilterQuestionType}
                                            disabled={!selectedFilterCertification}
                                        >
                                            <SelectTrigger className="h-9 w-full min-w-[130px] max-w-[180px] rounded-lg bg-background px-3 text-sm [&>span]:truncate">
                                                <SelectValue placeholder="All types" />
                                            </SelectTrigger>

                                            <SelectContent
                                                position="popper"
                                                align="start"
                                                sideOffset={6}
                                                className="max-h-60 w-[min(280px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1"
                                            >
                                                <SelectItem
                                                    value={ALL_FILTER_VALUE}
                                                    className="min-h-10"
                                                >
                                                    All types
                                                </SelectItem>

                                                <SelectItem value="MCQ" className="min-h-10">
                                                    Multiple Choice
                                                </SelectItem>

                                                <SelectItem value="MULTIPLE_ANSWER" className="min-h-10">
                                                    Multiple Answer
                                                </SelectItem>

                                                <SelectItem value="SHORT_ANSWER" className="min-h-10">
                                                    Short Answer
                                                </SelectItem>

                                                <SelectItem value="DESCRIPTIVE" className="min-h-10">
                                                    Descriptive
                                                </SelectItem>

                                                <SelectItem value="PROBLEM_SOLVING" className="min-h-10">
                                                    Problem Solving
                                                </SelectItem>

                                                <SelectItem
                                                    value="CRITICAL_THINKING"
                                                    className="min-h-10"
                                                >
                                                    Critical Thinking (all)
                                                </SelectItem>

                                                <SelectItem value="PROGRAMMING" className="min-h-10">
                                                    Programming
                                                </SelectItem>

                                                <SelectItem value="DIAGRAM" className="min-h-10">
                                                    Diagram
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>

                                        <Select
                                            value={filterDifficulty}
                                            onValueChange={setFilterDifficulty}
                                            disabled={!selectedFilterCertification}
                                        >
                                            <SelectTrigger className="h-9 w-full min-w-[120px] max-w-[160px] rounded-lg bg-background px-3 text-sm [&>span]:truncate">
                                                <SelectValue placeholder="Difficulty" />
                                            </SelectTrigger>

                                            <SelectContent
                                                position="popper"
                                                align="start"
                                                sideOffset={6}
                                                className="max-h-60 w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl p-1"
                                            >
                                                <SelectItem
                                                    value={ALL_FILTER_VALUE}
                                                    className="min-h-10"
                                                >
                                                    All difficulties
                                                </SelectItem>

                                                <SelectItem value="easy" className="min-h-10">
                                                    Easy
                                                </SelectItem>

                                                <SelectItem value="average" className="min-h-10">
                                                    Average
                                                </SelectItem>

                                                <SelectItem value="hard" className="min-h-10">
                                                    Hard
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                </div>
                        </div>

                        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/80 bg-background">
                            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4 py-2">
                                <h3 className="text-sm font-semibold text-foreground">Question library</h3>

                                <Badge variant="secondary" className="w-fit rounded-md px-2 py-0.5 text-xs">
                                    {selectedFilterCertification
                                        ? `${filteredQuestions.length} total`
                                        : isLockedToCertification
                                            ? "Loading"
                                            : "Choose a certification"}
                                </Badge>
                            </div>
                            <div className="min-h-0 flex-1 overflow-auto">
                                <Table className="min-w-[880px] [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-muted/35">
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="min-w-72">Question</TableHead>

                                            <TableHead>Type</TableHead>
                                            <TableHead>Lesson</TableHead>
                                            <TableHead>Difficulty</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead>Added by</TableHead>
                                            <TableHead>Updated</TableHead>

                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>

                                    <TableBody>
                                        {!selectedFilterCertification ||
                                        isQuestionsPending ||
                                        isQuestionsError ||
                                        paginatedQuestions.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={8} className="h-[390px]">
                                                    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                                                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                                                            <FileQuestion className="h-5 w-5 text-muted-foreground" />
                                                        </div>

                                                        <h3 className="mt-4 font-heading text-base font-bold text-foreground">
                                                            {isQuestionsError
                                                                ? "Questions could not be loaded"
                                                                : isQuestionsPending
                                                                    ? "Loading questions"
                                                                    : selectedFilterCertification
                                                                        ? "No questions found"
                                                                        : isLockedToCertification
                                                                            ? "Loading certification"
                                                                            : "Select a certification"}
                                                        </h3>

                                                        <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                                                            {isQuestionsError
                                                                ? "Check the API connection and try again."
                                                                : isQuestionsPending
                                                                    ? "Fetching the latest question bank records."
                                                                    : selectedFilterCertification
                                                                        ? "Try a different lesson, question type, or difficulty."
                                                                        : isLockedToCertification
                                                                            ? "Fetching this certification's course structure."
                                                                            : "Choose a certification above to view its questions."}
                                                        </p>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            paginatedQuestions.map((question) => {
                                                const lesson = filterLessonMap.get(
                                                    String(question.lessonId ?? ""),
                                                );

                                                return (
                                                    <TableRow key={question.questionId}>
                                                        <TableCell className="max-w-[360px]">
                                                            <p
                                                                className="line-clamp-2 font-medium text-foreground"
                                                                title={question.questionText}
                                                            >
                                                                {question.questionText}
                                                            </p>
                                                        </TableCell>

                                                        <TableCell>
                                                            <Badge variant="secondary">
                                                                {getQuestionTypeLabel(question.questionType)}
                                                                {subQuestionsByParent.get(question.questionId)?.length > 0 &&
                                                                    ` · +${subQuestionsByParent.get(question.questionId).length} sub`}
                                                            </Badge>
                                                        </TableCell>

                                                        <TableCell className="max-w-[220px]">
                                                            <p
                                                                className="truncate text-sm text-foreground"
                                                                title={lesson?.name}
                                                            >
                                                                {lesson?.name ?? "Unknown lesson"}
                                                            </p>
                                                        </TableCell>

                                                        <TableCell>
                                                            {getDifficultyLabel(question.difficultyLevel)}
                                                        </TableCell>

                                                        <TableCell>
                                                            <Badge variant="outline">Saved</Badge>
                                                        </TableCell>

                                                        <TableCell className="max-w-[200px] truncate text-sm text-muted-foreground">
                                                            {question.createdByEmail ?? "Platform"}
                                                        </TableCell>

                                                        <TableCell className="text-muted-foreground">
                                                            -
                                                        </TableCell>

                                                        <TableCell>
                                                            <div className="flex justify-end gap-1">
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    aria-label="View question"
                                                                    onClick={() =>
                                                                        openQuestionDialog(question, "view")
                                                                    }
                                                                >
                                                                    <Eye className="h-4 w-4" />
                                                                </Button>

                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    aria-label="Edit question"
                                                                    onClick={() =>
                                                                        openQuestionDialog(question, "edit")
                                                                    }
                                                                >
                                                                    <Pencil className="h-4 w-4" />
                                                                </Button>

                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    aria-label="Delete question"
                                                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                                    onClick={() =>
                                                                        handleDeleteSavedQuestion(question)
                                                                    }
                                                                >
                                                                    <Trash2 className="h-4 w-4" />
                                                                </Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })
                                        )}
                                    </TableBody>
                                </Table>
                            </div>

                            <Separator />

                            <div className="flex shrink-0 flex-col gap-2 bg-muted/20 px-4 py-2 sm:flex-row sm:items-center sm:justify-between">
                                <p className="min-w-0 truncate text-sm text-muted-foreground">
                                    {selectedFilterCertification
                                        ? `${filteredQuestions.length} question${
                                            filteredQuestions.length === 1 ? "" : "s"
                                        } for ${getCertificationTitle(
                                            selectedFilterCertification,
                                        )}`
                                        : "No certification selected"}
                                </p>

                                <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        aria-label="First page"
                                        disabled={questionPage === 1}
                                        onClick={() => setQuestionPage(1)}
                                    >
                                        <ChevronsLeft className="h-4 w-4" />
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        aria-label="Previous page"
                                        disabled={questionPage === 1}
                                        onClick={() =>
                                            setQuestionPage((currentPage) =>
                                                Math.max(1, currentPage - 1),
                                            )
                                        }
                                    >
                                        <ChevronLeft className="h-4 w-4" />
                                    </Button>

                                    <Button type="button" variant="outline" size="sm" disabled>
                                        {questionPage} / {questionPageCount}
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        aria-label="Next page"
                                        disabled={questionPage >= questionPageCount}
                                        onClick={() =>
                                            setQuestionPage((currentPage) =>
                                                Math.min(questionPageCount, currentPage + 1),
                                            )
                                        }
                                    >
                                        <ChevronRight className="h-4 w-4" />
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        aria-label="Last page"
                                        disabled={questionPage >= questionPageCount}
                                        onClick={() => setQuestionPage(questionPageCount)}
                                    >
                                        <ChevronsRight className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                </TabsContent>

                <TabsContent
                    value="question-builder"
                    className="m-0 min-h-0 flex-1 overflow-visible py-5 md:overflow-hidden data-[state=active]:flex data-[state=active]:flex-col"
                >
                    {target ? (
                        <div className="mx-4 mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
                            <span className="min-w-0 flex-1">
                                Building questions for{" "}
                                <span className="font-semibold text-foreground">{target.title || "this assessment"}</span>
                                {focusNeeded ? (
                                    <span className="text-muted-foreground"> · add {focusNeeded} more</span>
                                ) : null}
                                <span className="text-muted-foreground"> · {existingLessonQuestions.length} in its scope</span>
                            </span>
                            {scopeLessons && scopeLessons.length > 1 ? (
                                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                                    New questions go to
                                    <select
                                        className="h-8 max-w-[22rem] rounded-md border border-border bg-background px-2 text-sm text-foreground"
                                        value={selectedLesson?.id ?? ""}
                                        onChange={(event) => chooseTargetLesson(event.target.value)}
                                    >
                                        {scopeLessons.map((lesson) => (
                                            <option key={lesson.id} value={lesson.id}>
                                                {lesson.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            ) : null}
                        </div>
                    ) : focus ? (
                        <div className="mx-4 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-sm dark:border-amber-700 dark:bg-amber-950/30">
                            <span className="min-w-0 flex-1">
                                Adding questions for{" "}
                                <span className="font-semibold text-foreground">{focus}</span>
                                {focusNeeded ? (
                                    <span className="text-muted-foreground"> · add {focusNeeded} more to its scope</span>
                                ) : null}
                                {focusMajorTitle ? (
                                    <span className="text-muted-foreground"> · showing {focusMajorTitle} lessons</span>
                                ) : null}
                            </span>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setFocus("")}>
                                Show all
                            </Button>
                        </div>
                    ) : null}
                    {builderMode === "" ? (
                        <div className="flex flex-1 items-center justify-center p-6">
                            <div className="w-full max-w-2xl rounded-2xl border border-border/80 bg-gradient-to-br from-background via-background to-primary/5 p-8 text-center shadow-lg shadow-primary/5">
                                <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
                                    Question Builder
                                </h2>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Choose how you want to add questions to this
                                    certification.
                                </p>

                                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                                    <button
                                        type="button"
                                        onClick={() => setBuilderMode("manual")}
                                        className="group flex flex-col items-center gap-3 rounded-xl border border-border/80 bg-background/90 p-6 text-center shadow-sm transition duration-200 hover:-translate-y-1 hover:border-primary/60 hover:bg-primary/5 hover:shadow-md"
                                    >
                                        <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                                            <FileQuestion className="h-6 w-6" />
                                        </span>
                                        <span className="font-medium text-foreground">
                                            Create Manually
                                        </span>
                                        <span className="text-xs text-muted-foreground">
                                            Pick a lesson and build each question by hand.
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setBuilderMode("generate")}
                                        className="group flex flex-col items-center gap-3 rounded-xl border border-border/80 bg-background/90 p-6 text-center shadow-sm transition duration-200 hover:-translate-y-1 hover:border-primary/60 hover:bg-primary/5 hover:shadow-md"
                                    >
                                        <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                                            <UploadIcon className="h-6 w-6" />
                                        </span>
                                        <span className="font-medium text-foreground">
                                            Generate with AI
                                        </span>
                                        <span className="text-xs text-muted-foreground">
                                            Draft questions from certification knowledge or
                                            uploaded files.
                                        </span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex min-h-0 flex-1 flex-col gap-3">
                            {builderMode === "generate" ? (
                                <div className="flex min-h-0 flex-1 flex-col gap-3">
                                    <div className="shrink-0 space-y-2">
                                        {isLockedToCertification ? (
                                            <p className="text-xs text-muted-foreground">
                                                Use "Generate Questions" to create draft questions
                                                for this certification, then review and save them.
                                            </p>
                                        ) : (
                                        <>
                                            <p className="text-sm font-medium text-foreground">
                                                Certification
                                            </p>
                                            <Select
                                                value={selectedCertificationId}
                                                onValueChange={handleBuilderCertificationChange}
                                                disabled={isPending}
                                            >
                                                <SelectTrigger className="h-10 w-full min-w-0 rounded-lg bg-background px-3 text-sm [&>span]:truncate">
                                                    <SelectValue placeholder="Select a certification" />
                                                </SelectTrigger>
                                                <SelectContent
                                                    position="popper"
                                                    align="start"
                                                    sideOffset={6}
                                                    className="max-h-72 w-[min(440px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1"
                                                >
                                                    <SelectGroup>
                                                        {certifications.map((certification, index) => (
                                                            <SelectItem
                                                                key={
                                                                    certification.certificationId ??
                                                                    certification.id ??
                                                                    index
                                                                }
                                                                value={getCertificationValue(certification)}
                                                                title={getCertificationTitle(certification)}
                                                                className="h-auto min-h-10 whitespace-normal py-2 pr-8 text-sm leading-5"
                                                            >
                                                                {getCertificationTitle(certification)}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectGroup>
                                                </SelectContent>
                                            </Select>
                                            <p className="text-xs text-muted-foreground">
                                                Choose a certification, then use "Generate Questions" to
                                                create draft questions you can review and save.
                                            </p>
                                        </>
                                        )}
                                    </div>

                                    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded-2xl border border-border/80 bg-background shadow-sm md:overflow-hidden">
                                        <main className="min-h-0 min-w-0 bg-muted/20 md:overflow-y-auto">
                                            <div className="mx-auto w-full max-w-4xl space-y-4 p-5 sm:p-6">
                                        {selectedLesson && (
                                            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-background/80 px-3 py-2">
                                                <MobileQuestionTypePicker onAdd={addQuestion} />
                                                <span className="mr-1 hidden text-xs font-medium text-muted-foreground sm:inline">Add:</span>
                                                {questionTypes.map((questionType) => {
                                                    const Icon = questionType.icon;
                                                    return (
                                                        <Button
                                                            key={questionType.id}
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            className="hidden h-8 gap-1.5 px-2.5 text-xs sm:inline-flex"
                                                            onClick={() => addQuestion(questionType)}
                                                        >
                                                            <Icon className="h-3.5 w-3.5" />
                                                            {questionType.title}
                                                        </Button>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        {Object.keys(validationErrors).length > 0 && (
                                            <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                                <div>
                                                    <p className="font-semibold">
                                                        Some required question details are missing.
                                                    </p>
                                                    <p className="mt-1 text-xs leading-5">
                                                        Review the highlighted question cards, complete the
                                                        required fields, then save again.
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {questions.length === 0 ? (
                                            <EmptyState
                                                icon={FileQuestion}
                                                title="No questions generated yet"
                                                description={
                                                    selectedCertification
                                                        ? 'Click "Generate Questions" to create draft questions for this certification.'
                                                        : "Select a certification to begin."
                                                }
                                            />
                                        ) : (
                                            <div className="space-y-4">
                                                {questions.map((question, index) => {
                                                    function handleRemove() {
                                                        removeQuestion(question.id);
                                                    }
                                                    function handleDataChange(updater) {
                                                        updateQuestionData(question.id, updater);
                                                    }
                                                    return (
                                                        <QuestionCardWrapper
                                                            key={question.id}
                                                            question={question}
                                                            index={index}
                                                            validationErrors={validationErrors}
                                                            onRemove={handleRemove}
                                                            onDataChange={handleDataChange}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        )}
                                            </div>
                                        </main>
                                    </div>
                                </div>
                            ) : (
                            <div className={true
                                ? "grid min-h-0 w-full flex-1 overflow-y-auto rounded-2xl border border-border/80 bg-background shadow-sm md:overflow-hidden xl:grid-cols-[minmax(0,1fr)_280px]"
                                : "grid min-h-0 w-full flex-1 overflow-y-auto rounded-2xl border border-border/80 bg-background shadow-sm md:grid-cols-[260px_minmax(0,1fr)] md:overflow-hidden xl:grid-cols-[260px_minmax(0,1fr)_280px]"}>
                        {false && (
                        <div className="space-y-2 border-b border-border p-3 md:hidden">
                            {!isLockedToCertification ? <Select value={selectedCertificationId} onValueChange={handleBuilderCertificationChange} disabled={isPending}><SelectTrigger className="w-full min-w-0" aria-label="Builder certification"><SelectValue placeholder="Select a certification" /></SelectTrigger><SelectContent position="popper" className="max-w-[calc(100vw-2rem)]">{certifications.map((certification) => <SelectItem key={getCertificationValue(certification)} value={getCertificationValue(certification)} className="whitespace-normal">{getCertificationTitle(certification)}</SelectItem>)}</SelectContent></Select> : null}
                            <LessonPicker options={builderLessons.map((lesson) => ({ value: lesson.id, label: lesson.name, description: `${lesson.majorCategoryTitle} / ${lesson.middleCategoryTitle}` }))} value={selectedLesson?.id ?? ""} disabled={!selectedCertification} onValueChange={(value) => {
                                const lesson = builderLessons.find((item) => item.id === value);
                                return lesson ? handleLessonSelect({ lesson, lessonId: lesson.id, majorCategoryTitle: lesson.majorCategoryTitle, middleCategoryTitle: lesson.middleCategoryTitle }) : false;
                            }} />
                        </div>
                        )}
                        {false && (
                        <aside className="hidden min-h-0 border-border bg-background/95 md:block md:overflow-y-auto md:border-r">
                            <div className="space-y-4 p-4">
                                <div>
                                    <p className="text-sm font-medium text-foreground">
                                        Course Structure
                                    </p>

                                    {!isLockedToCertification && (
                                    <Select
                                        value={selectedCertificationId}
                                        onValueChange={handleBuilderCertificationChange}
                                        disabled={isPending}
                                    >
                                        <SelectTrigger
                                            id="builder-certification"
                                            className="mt-3 h-10 w-full min-w-0 rounded-lg bg-background px-3 text-sm [&>span]:truncate"
                                        >
                                            <SelectValue placeholder="Select a certification" />
                                        </SelectTrigger>

                                        <SelectContent
                                            position="popper"
                                            align="start"
                                            sideOffset={6}
                                            className="max-h-72 w-[min(440px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1"
                                        >
                                            <SelectGroup>
                                                {certifications.map((certification, index) => (
                                                    <SelectItem
                                                        key={
                                                            certification.certificationId ??
                                                            certification.id ??
                                                            index
                                                        }
                                                        value={getCertificationValue(certification)}
                                                        title={getCertificationTitle(certification)}
                                                        className="h-auto min-h-10 whitespace-normal py-2 pr-8 text-sm leading-5"
                                                    >
                                                        {getCertificationTitle(certification)}
                                                    </SelectItem>
                                                ))}
                                            </SelectGroup>
                                        </SelectContent>
                                    </Select>
                                    )}
                                </div>

                                <div className="relative">
                                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

                                    <Input
                                        value={lessonSearch}
                                        onChange={(event) => setLessonSearch(event.target.value)}
                                        placeholder="Search lessons..."
                                        className="pl-9"
                                        disabled={!selectedCertification}
                                    />
                                </div>

                                <Separator />

                                {isError ? (
                                    <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-4 text-sm text-destructive">
                                        Certifications could not be loaded.
                                    </div>
                                ) : !selectedCertification ? (
                                    <EmptyState
                                        size="sm"
                                        title={
                                            isLockedToCertification
                                                ? "Loading course structure"
                                                : "No certification selected"
                                        }
                                        description={
                                            isLockedToCertification
                                                ? "Fetching the lessons for this certification."
                                                : "Select a certification to view its course structure."
                                        }
                                    />
                                ) : (
                                    <div className="space-y-4">
                                        {visibleStructure.map((majorCategory) => (
                                            <section
                                                key={majorCategory.key}
                                                className="overflow-hidden rounded-lg border border-border bg-background"
                                            >
                                                <div className="border-b border-border bg-muted/40 px-3 py-2.5">
                                                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                                                        Major Category
                                                    </p>

                                                    <p
                                                        className="truncate text-sm font-semibold text-foreground"
                                                        title={majorCategory.title}
                                                    >
                                                        {majorCategory.title}
                                                    </p>
                                                </div>

                                                <div className="space-y-4 p-3">
                                                    {majorCategory.visibleMiddleCategories.map(
                                                        (middleCategory) => (
                                                            <div key={middleCategory.key} className="min-w-0">
                                                                <div className="mb-1.5 flex min-w-0 items-center gap-2 px-2">
                                                                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />

                                                                    <p
                                                                        className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                                                                        title={middleCategory.title}
                                                                    >
                                                                        {middleCategory.title}
                                                                    </p>

                                                                    <span className="shrink-0 text-[11px] text-muted-foreground">
                                    {middleCategory.visibleLessons.length}
                                  </span>
                                                                </div>

                                                                <div className="space-y-1">
                                                                    {middleCategory.visibleLessons.map(
                                                                        (lesson, lessonIndex) => {
                                                                            const lessonId = String(
                                                                                lesson.lessonId ??
                                                                                lesson.id ??
                                                                                `${middleCategory.key}-lesson-${lessonIndex}`,
                                                                            );

                                                                            const lessonName =
                                                                                lesson.name ??
                                                                                lesson.title ??
                                                                                "Untitled Lesson";

                                                                            const isSelected =
                                                                                selectedLesson?.id === lessonId;

                                                                            return (
                                                                                <button
                                                                                    key={lessonId}
                                                                                    type="button"
                                                                                    aria-pressed={isSelected}
                                                                                    title={lessonName}
                                                                                    onClick={() =>
                                                                                        handleLessonSelect({
                                                                                            lesson,
                                                                                            lessonId,
                                                                                            majorCategoryTitle:
                                                                                            majorCategory.title,
                                                                                            middleCategoryTitle:
                                                                                            middleCategory.title,
                                                                                        })
                                                                                    }
                                                                                    className={`flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition ${
                                                                                        isSelected
                                                                                            ? "bg-primary text-primary-foreground"
                                                                                            : "text-foreground hover:bg-muted"
                                                                                    }`}
                                                                                >
                                                                                    <FileText
                                                                                        className={`h-4 w-4 shrink-0 ${
                                                                                            isSelected
                                                                                                ? "text-primary-foreground"
                                                                                                : "text-muted-foreground"
                                                                                        }`}
                                                                                    />

                                                                                    <span className="min-w-0 flex-1 truncate">
                                            {lessonName}
                                          </span>
                                                                                </button>
                                                                            );
                                                                        },
                                                                    )}
                                                                </div>
                                                            </div>
                                                        ),
                                                    )}
                                                </div>
                                            </section>
                                        ))}

                                        {normalizedLessonSearch && !hasMatchingLesson && (
                                            <EmptyState
                                                size="sm"
                                                title="No lessons found"
                                                description="Try another lesson name."
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        </aside>
                        )}

                        <main className="min-h-0 min-w-0 bg-muted/30 md:overflow-y-auto">
                            <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-3 sm:p-6">
                                {!selectedLesson ? (
                                    <EmptyState
                                        icon={BookOpen}
                                        title="Select a lesson first"
                                        description="Choose a lesson from the course structure to create questions."
                                    />
                                ) : (
                                    <>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="min-w-0 flex-1">
                                                <h2 className="break-words text-base font-bold text-foreground sm:text-lg">
                                                    {target ? target.title || "New questions" : "New questions"}
                                                </h2>
                                                <p className="mt-0.5 text-xs text-muted-foreground">
                                                    Choose each question's lesson on its card.
                                                </p>
                                            </div>

                                            <p className="shrink-0 text-sm text-muted-foreground">
                                                {target ? `${existingLessonQuestions.length} in its scope · ` : ""}
                                                {questions.length} new
                                            </p>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-background px-3 py-2 shadow-sm sm:sticky sm:top-0 sm:z-10 xl:hidden">
                                            <MobileQuestionTypePicker onAdd={addQuestion} />
                                            <span className="mr-1 hidden text-xs font-medium text-muted-foreground sm:inline">Add:</span>
                                            {questionTypes.map((questionType) => {
                                                const Icon = questionType.icon;
                                                return (
                                                    <Button
                                                        key={questionType.id}
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        className="hidden h-8 gap-1.5 px-2.5 text-xs sm:inline-flex"
                                                        onClick={() => addQuestion(questionType)}
                                                    >
                                                        <Icon className="h-3.5 w-3.5" />
                                                        {questionType.title}
                                                    </Button>
                                                );
                                            })}
                                        </div>

                                        {Object.keys(validationErrors).length > 0 && (
                                            <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />

                                                <div>
                                                    <p className="font-semibold">
                                                        Some required question details are missing.
                                                    </p>

                                                    <p className="mt-1 text-xs leading-5">
                                                        Review the highlighted question cards, complete the
                                                        required fields, then save again.
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {target && existingLessonQuestions.length > 0 ? (
                                            <ExistingLessonQuestions questions={existingLessonQuestions} />
                                        ) : null}

                                        {questions.length === 0 ? (
                                            <EmptyState
                                                icon={FileQuestion}
                                                title={existingLessonQuestions.length ? "No new questions yet" : "No questions added yet"}
                                                description="Pick a question type from the Add question panel to add one."
                                            />
                                        ) : (
                                            questions.map((question, index) => {
                                                function handleRemove() {
                                                    removeQuestion(question.id);
                                                }
                                                function handleDataChange(updater) {
                                                    updateQuestionData(question.id, updater);
                                                }
                                                return (
                                                    <div
                                                        key={question.id}
                                                        id={`draft-question-${question.id}`}
                                                        className="scroll-mt-16 xl:scroll-mt-4"
                                                    >
                                                        <QuestionCardWrapper
                                                            question={question}
                                                            index={index}
                                                            validationErrors={validationErrors}
                                                            onRemove={handleRemove}
                                                            onDataChange={handleDataChange}
                                                        />
                                                    </div>
                                                );
                                            })
                                        )}
                                    </>
                                )}
                            </div>
                        </main>

                        <aside className="hidden min-h-0 flex-col border-l border-border bg-background xl:flex">
                            <div className="min-h-0 flex-1 overflow-y-auto p-3">
                                <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                                    Add question
                                </p>
                                <p className="mb-3 truncate text-xs text-muted-foreground">
                                    {selectedLesson
                                        ? "Pick a type; set its lesson on the card."
                                        : "Loading lessons..."}
                                </p>
                                <div className="grid grid-cols-2 gap-2">
                                    {questionTypes.map((questionType) => {
                                        const Icon = questionType.icon;
                                        return (
                                            <button
                                                key={questionType.id}
                                                type="button"
                                                title={questionType.description}
                                                disabled={!selectedLesson}
                                                onClick={() => addQuestion(questionType)}
                                                className="group flex flex-col items-center gap-2 rounded-lg border bg-muted/30 px-2 py-3 text-center transition hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm disabled:pointer-events-none disabled:opacity-40"
                                            >
                                                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-background text-muted-foreground shadow-sm group-hover:text-primary">
                                                    <Icon className="h-4 w-4" />
                                                </span>
                                                <span className="text-xs font-medium leading-tight">
                                                    {questionType.title}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {questions.length > 0 && (
                                    <>
                                        <div className="mb-2 mt-5 flex items-center justify-between gap-2">
                                            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                                                Drafts ({questions.length})
                                            </p>
                                            <button
                                                type="button"
                                                onClick={removeAllQuestions}
                                                disabled={isSavingQuestions}
                                                className="rounded px-1.5 py-0.5 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
                                            >
                                                Remove all
                                            </button>
                                        </div>
                                        <div className="space-y-1">
                                            {questions.map((question, index) => {
                                                const hasErrors = Boolean(validationErrors[question.id]);
                                                return (
                                                    <button
                                                        key={question.id}
                                                        type="button"
                                                        onClick={() => scrollToDraft(question.id)}
                                                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition hover:bg-muted ${
                                                            hasErrors ? "text-destructive" : ""
                                                        }`}
                                                    >
                                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-background text-xs font-semibold ring-1 ring-border">
                                                            {index + 1}
                                                        </span>
                                                        <span className="min-w-0 flex-1 truncate">
                                                            {question.data.question?.trim() || question.questionTypeName}
                                                        </span>
                                                        {hasErrors && <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </>
                                )}
                            </div>
                        </aside>
                            </div>
                            )}
                        </div>
                    )}
                </TabsContent>
            </Tabs>

            <Dialog
                open={questionDialog.open}
                onOpenChange={(open) => {
                    if (!open && !isUpdatingQuestion) {
                        closeQuestionDialog();
                    }
                }}
            >
                <DialogContent className="max-h-[calc(100dvh-4rem)] w-[calc(100vw-2rem)] max-w-none overflow-y-auto sm:w-[calc(100vw-4rem)] lg:w-[min(1180px,calc(100vw-4rem))]">
                    <DialogHeader>
                        <DialogTitle>
                            {questionDialog.mode === "edit"
                                ? "Edit Question"
                                : "View Question"}
                        </DialogTitle>

                        <DialogDescription>
                            {questionDialog.mode === "edit"
                                ? "Update the saved question details."
                                : "Review the saved question details."}
                        </DialogDescription>
                    </DialogHeader>

                    {questionForm && (
                        <div className="space-y-5">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label>Question Type</Label>

                                    <Select value={questionForm.questionType} disabled>
                                        <SelectTrigger className="h-10 rounded-lg bg-muted/30 px-3 text-sm">
                                            <SelectValue />
                                        </SelectTrigger>

                                        <SelectContent
                                            position="popper"
                                            align="start"
                                            sideOffset={6}
                                            className="max-h-60 w-[min(280px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1"
                                        >
                                            <SelectItem value="MCQ" className="min-h-10">
                                                Multiple Choice
                                            </SelectItem>
                                            <SelectItem value="MULTIPLE_ANSWER" className="min-h-10">
                                                Multiple Answer
                                            </SelectItem>
                                            <SelectItem value="SHORT_ANSWER" className="min-h-10">
                                                Short Answer
                                            </SelectItem>
                                            <SelectItem value="DESCRIPTIVE" className="min-h-10">
                                                Descriptive
                                            </SelectItem>
                                            <SelectItem value="PROBLEM_SOLVING" className="min-h-10">
                                                Problem Solving
                                            </SelectItem>
                                            <SelectItem
                                                value="CRITICAL_THINKING"
                                                className="min-h-10"
                                            >
                                                Critical Thinking
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="saved-question-difficulty">Difficulty</Label>

                                    <Select
                                        value={questionForm.difficultyLevel}
                                        onValueChange={(value) =>
                                            setQuestionFormField("difficultyLevel", value)
                                        }
                                        disabled={questionDialog.mode !== "edit"}
                                    >
                                        <SelectTrigger id="saved-question-difficulty" className="h-10 w-full rounded-lg bg-background px-3 text-sm">
                                            <SelectValue placeholder="Select difficulty" />
                                        </SelectTrigger>

                                        <SelectContent
                                            position="popper"
                                            align="start"
                                            sideOffset={6}
                                            className="max-h-60 w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl p-1"
                                        >
                                            <SelectItem value="easy" className="min-h-10">
                                                Easy
                                            </SelectItem>
                                            <SelectItem value="average" className="min-h-10">
                                                Average
                                            </SelectItem>
                                            <SelectItem value="hard" className="min-h-10">
                                                Hard
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label>Question Prompt</Label>

                                <Textarea
                                    value={questionForm.questionText}
                                    onChange={(event) =>
                                        setQuestionFormField("questionText", event.target.value)
                                    }
                                    readOnly={questionDialog.mode !== "edit"}
                                    className="min-h-32"
                                />
                            </div>

                            <div className="grid gap-4">
                                <div className="space-y-2">
                                    <Label>Lesson</Label>

                                    <Select
                                        value={questionForm.lessonId}
                                        onValueChange={(value) =>
                                            setQuestionFormField("lessonId", value)
                                        }
                                        disabled={questionDialog.mode !== "edit"}
                                    >
                                        <SelectTrigger className="h-10 min-w-0 rounded-lg bg-background px-3 text-sm [&>span]:truncate">
                                            <SelectValue placeholder="Select lesson" />
                                        </SelectTrigger>

                                        <SelectContent
                                            position="popper"
                                            align="start"
                                            sideOffset={6}
                                            className="max-h-72 w-[min(400px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-1"
                                        >
                                            {filterLessons.map((lesson) => (
                                                <SelectItem
                                                    key={lesson.id}
                                                    value={String(lesson.numericId ?? lesson.id)}
                                                    title={lesson.name}
                                                    className="h-auto min-h-10 whitespace-normal py-2 pr-8 text-sm leading-5"
                                                >
                                                    {lesson.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {questionDialog.question?.choices?.length > 0 && (
                                <div className="space-y-2">
                                    <Label>Choices</Label>

                                    <div className="space-y-2 rounded-lg border border-border p-3">
                                        {questionDialog.question.choices.map((choice, index) => (
                                            <div
                                                key={choice.choiceId ?? index}
                                                className="flex gap-2 text-sm"
                                            >
                                                <Badge variant={choice.correct ? "default" : "outline"}>
                                                    {String.fromCharCode(65 + index)}
                                                </Badge>

                                                <p className="min-w-0 flex-1">{choice.choiceText}</p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {viewedSubQuestions.length > 0 && (
                                <div className="space-y-2">
                                    <Label>Sub-questions ({viewedSubQuestions.length})</Label>

                                    <div className="space-y-2">
                                        {viewedSubQuestions.map((subQuestion, index) => {
                                            const answer = subQuestionAnswers[subQuestion.questionId];
                                            return (
                                                <div
                                                    key={subQuestion.questionId}
                                                    className="rounded-lg border border-border p-3 text-sm"
                                                >
                                                    <div className="flex gap-2">
                                                        <Badge variant="outline">{index + 1}</Badge>
                                                        <p className="min-w-0 flex-1 whitespace-pre-wrap">
                                                            {subQuestion.questionText}
                                                        </p>
                                                    </div>
                                                    <div className="mt-2 rounded-md bg-muted/40 px-3 py-2">
                                                        <p className="text-xs font-medium text-muted-foreground">
                                                            Expected answer
                                                        </p>
                                                        <p className="mt-0.5 whitespace-pre-wrap">
                                                            {answer === undefined
                                                                ? "Loading..."
                                                                : answer === null
                                                                    ? "Could not load the answer."
                                                                    : answer || "No answer saved."}
                                                        </p>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div className="flex justify-end gap-2 border-t border-border pt-4">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={closeQuestionDialog}
                                    disabled={isUpdatingQuestion}
                                >
                                    Close
                                </Button>

                                {questionDialog.mode === "edit" && (
                                    <Button
                                        type="button"
                                        onClick={handleUpdateSavedQuestion}
                                        disabled={isUpdatingQuestion}
                                        className="min-w-[128px]"
                                    >
                                        {isUpdatingQuestion
                                            ? "Saving..."
                                            : "Save Changes"}
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            <QuestionFileGeneratorDialog
                open={isQuestionFileGeneratorOpen}
                onOpenChange={setIsQuestionFileGeneratorOpen}
                onGenerate={handleGenerateQuestionsFromFiles}
                selectedCertification={selectedCertification}
                isGenerating={isGeneratingQuestions}
            />

            <AiGenerationProgress
                open={isGeneratingQuestions}
                title="Starting question generation"
                description={getCertificationTitle(selectedCertification)}
                stepDurationMs={4000}
                steps={[
                    "Reading uploaded documents",
                    "Uploading source material",
                    "Queuing question generation",
                ]}
                sentences={[
                    "This part is quick — drafting the questions happens in the background.",
                    "You'll get a notification here once they're ready to review.",
                    "Feel free to keep working; no need to wait on this screen.",
                ]}
            />

            <FeedbackDialog
                open={feedbackDialog.open}
                type={feedbackDialog.type}
                title={feedbackDialog.title}
                description={feedbackDialog.description}
                onClose={closeFeedbackDialog}
            />
        </section>
        </BuilderLessonsContext.Provider>
    );
}

export { QuestionBank };

export default QuestionBank;
