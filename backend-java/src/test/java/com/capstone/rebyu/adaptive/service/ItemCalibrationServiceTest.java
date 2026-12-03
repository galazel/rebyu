package com.capstone.rebyu.adaptive.service;

import com.capstone.rebyu.adaptive.engine.IrtModel;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ItemCalibrationServiceTest {

    /** Learners spread across the ability range answering an item whose true difficulty is trueB. */
    private static List<double[]> simulate(double trueB, double a, double c, int n, long seed) {
        Random random = new Random(seed);
        IrtModel.ItemParams item = new IrtModel.ItemParams(a, trueB, c);
        List<double[]> out = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            double theta = -2.5 + 5.0 * random.nextDouble();
            double score = random.nextDouble() < IrtModel.probability(theta, item) ? 1.0 : 0.0;
            out.add(new double[]{theta, score});
        }
        return out;
    }

    @Test
    void manyAnswersFindTheTrueDifficultyEvenWhenTheLabelIsWrong() {
        // Labelled EASY (-1.5) but really hard (1.2): 400 answers should pull it there.
        double b = ItemCalibrationService.estimateDifficulty(simulate(1.2, 1.0, 0.25, 400, 7), 1.0, 0.25, -1.5);
        assertEquals(1.2, b, 0.4);
        assertEquals("HARD", ItemCalibrationService.bandOf(b));
    }

    @Test
    void aFewAnswersOnlyNudgeTheLabel() {
        double b = ItemCalibrationService.estimateDifficulty(simulate(1.5, 1.0, 0.25, 5, 3), 1.0, 0.25, -1.5);
        assertTrue(b < 0.0, "five answers must not move an EASY item past AVERAGE, got " + b);
    }

    @Test
    void bandsSplitHalfwayBetweenTheLabelDefaults() {
        assertEquals("EASY", ItemCalibrationService.bandOf(-0.8));
        assertEquals("AVERAGE", ItemCalibrationService.bandOf(-0.7));
        assertEquals("AVERAGE", ItemCalibrationService.bandOf(0.7));
        assertEquals("HARD", ItemCalibrationService.bandOf(0.8));
    }

    @Test
    void eachQuestionTypeCarriesItsOwnGuess() {
        assertEquals(0.25, AdaptivePolicy.itemParams("EASY", null, "MCQ").c());
        assertEquals(0.25, AdaptivePolicy.itemParams("EASY", null, "MULTIPLE_CHOICE").c());
        assertEquals(0.5, AdaptivePolicy.itemParams("EASY", null, "TRUE_FALSE").c());
        assertEquals(0.10, AdaptivePolicy.itemParams("EASY", null, "MULTIPLE_ANSWER").c());
        for (String typed : new String[]{"SHORT_ANSWER", "DESCRIPTIVE", "PROBLEM_SOLVING",
                "PROGRAMMING", "DIAGRAM", "CRITICAL_THINKING"}) {
            assertEquals(0.0, AdaptivePolicy.itemParams("EASY", null, typed).c(), typed);
        }
    }

    @Test
    void aMeasuredDifficultyReplacesTheLabelDefault() {
        assertEquals(-1.5, AdaptivePolicy.itemParams("EASY", null, "MCQ").b());
        assertEquals(0.9, AdaptivePolicy.itemParams("EASY", 0.9, "MCQ").b());
    }
}
