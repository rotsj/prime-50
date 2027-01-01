export type Category = 'Lower Body' | 'Upper Body' | 'Core' | 'Mobility'
export type CameraPreset = 'side' | 'front' | 'threeQuarter'

export interface Exercise {
  /** Also the key in the pose registry and any saved routines. */
  id: string
  name: string
  category: Category
  difficulty?: 'Beginner' | 'Intermediate' | 'Advanced'
  equipment?: string
  defaultWorkSec: number
  defaultRestSec: number
  cues: string[]
  easier: string
  cameraPreset: CameraPreset
  /** One full loop, including both sides for alternating moves. */
  cycleSec: number
  /** Normalized time for preview thumbnails. */
  previewPhase: number
  /** Approximate maximum height of the moving figure in metres. */
  frameHeight: number
}

export const exercises: Exercise[] = [
  {
    id: 'reverse-lunge',
    name: 'Reverse Lunge',
    category: 'Lower Body',
    defaultWorkSec: 30,
    defaultRestSec: 15,
    cues: [
      'Step back onto the ball of one foot.',
      'Keep your front heel down as you lower your back knee.',
      'Push through your front foot and switch sides.',
    ],
    easier: 'Hold a sturdy chair and take a shorter step back.',
    cameraPreset: 'side',
    cycleSec: 7.6,
    previewPhase: 0.25,
    frameHeight: 1.8,
  },
  {
    id: 'squat',
    name: 'Bodyweight Squat',
    category: 'Lower Body',
    defaultWorkSec: 40,
    defaultRestSec: 20,
    cues: [
      'Stand with feet just wider than your hips.',
      'Sit back, heels down and knees tracking over toes.',
      'Press the floor away to stand tall.',
    ],
    easier: 'Sit down on a firm chair and stand back up.',
    cameraPreset: 'threeQuarter',
    cycleSec: 4,
    previewPhase: 0.5,
    frameHeight: 1.8,
  },
  {
    id: 'push-up',
    difficulty: 'Intermediate',
    name: 'Push-Up',
    category: 'Upper Body',
    defaultWorkSec: 30,
    defaultRestSec: 20,
    cues: [
      'Set your hands just outside your shoulders.',
      'Lower your chest with elbows angled back.',
      'Press up with hips and shoulders together.',
    ],
    easier: 'Place your hands on a wall or a stable counter.',
    cameraPreset: 'side',
    cycleSec: 3.8,
    previewPhase: 0.34,
    frameHeight: 0.94,
  },
  {
    id: 'glute-bridge',
    name: 'Glute Bridge',
    category: 'Lower Body',
    defaultWorkSec: 40,
    defaultRestSec: 20,
    cues: [
      'Lie on your back with knees bent and feet flat.',
      'Lift until shoulders, hips and knees line up.',
      'Keep your ribs down and lower slowly.',
    ],
    easier: 'Lift only a few inches, then lower with control.',
    cameraPreset: 'side',
    cycleSec: 4.4,
    previewPhase: 0.5,
    frameHeight: 0.78,
  },
  {
    id: 'plank',
    difficulty: 'Intermediate',
    name: 'Plank',
    category: 'Core',
    defaultWorkSec: 30,
    defaultRestSec: 15,
    cues: [
      'Place your elbows under your shoulders.',
      'Rest your forearms flat and tuck your toes.',
      'Brace your core and stay straight from head to heels.',
    ],
    easier: 'Keep your forearms down and lower your knees. Hold a straight line from head to knees.',
    cameraPreset: 'side',
    cycleSec: 4.8,
    previewPhase: 0.25,
    frameHeight: 0.72,
  },
  {
    id: 'jumping-jack',
    difficulty: 'Intermediate',
    name: 'Jumping Jack',
    category: 'Lower Body',
    defaultWorkSec: 30,
    defaultRestSec: 20,
    cues: [
      'Start tall with soft knees.',
      'Jump your feet apart as you raise your arms.',
      'Land with soft knees and spring back to centre.',
    ],
    easier: 'Step one foot out at a time and lift your arms to shoulder height.',
    cameraPreset: 'front',
    cycleSec: 1.46,
    previewPhase: 0.43,
    frameHeight: 2.2,
  },
  {
    id: 'dead-bug',
    name: 'Dead Bug',
    category: 'Core',
    defaultWorkSec: 40,
    defaultRestSec: 20,
    cues: [
      'Lie back with knees over hips and arms up.',
      'Reach one arm back and the opposite leg out.',
      'Keep your lower back against the mat as you switch.',
    ],
    easier: 'Keep both arms up and tap one heel down at a time.',
    cameraPreset: 'side',
    cycleSec: 8,
    previewPhase: 0.25,
    frameHeight: 0.92,
  },
  {
    id: 'bird-dog',
    name: 'Bird Dog',
    category: 'Core',
    defaultWorkSec: 40,
    defaultRestSec: 20,
    cues: [
      'Place hands under shoulders and knees under hips.',
      'Reach one arm and the opposite leg in line with your back.',
      'Keep your hips level as you switch sides.',
    ],
    easier: 'Keep both palms down and slide one foot back on the mat.',
    cameraPreset: 'side',
    cycleSec: 8,
    previewPhase: 0.25,
    frameHeight: 0.94,
  },
  {
    id: 'calf-raise',
    name: 'Calf Raise',
    category: 'Lower Body',
    defaultWorkSec: 40,
    defaultRestSec: 15,
    cues: [
      'Stand hip-width apart with knees slightly bent.',
      'Rise evenly onto the balls of both feet.',
      'Pause at the top and lower slowly.',
    ],
    easier: 'Hold a wall for balance and use a smaller lift.',
    cameraPreset: 'threeQuarter',
    cycleSec: 3.6,
    previewPhase: 0.5,
    frameHeight: 1.86,
  },
  {
    id: 'knee-push-up',
    name: 'Knee Push-Up',
    category: 'Upper Body',
    defaultWorkSec: 30,
    defaultRestSec: 20,
    cues: [
      'Rest your knees on a padded mat.',
      'Keep a straight line from knees to head.',
      'Bend your elbows back, lower your chest and press up.',
    ],
    easier: 'Try a standing push-up against a wall.',
    cameraPreset: 'threeQuarter',
    cycleSec: 3.8,
    previewPhase: 0.3,
    frameHeight: 0.94,
  },
  {
    id: 'arm-circle',
    name: 'Arm Circles',
    category: 'Mobility',
    defaultWorkSec: 30,
    defaultRestSec: 15,
    cues: [
      'Stand tall with arms out to the sides.',
      'Draw small, steady circles with your hands.',
      'Relax your shoulders away from your ears.',
    ],
    easier: 'Bend your elbows and make the circles smaller.',
    cameraPreset: 'front',
    cycleSec: 2.3,
    previewPhase: 0.12,
    frameHeight: 1.8,
  },
  {
    id: 'hip-hinge',
    name: 'Hip Hinge',
    category: 'Mobility',
    defaultWorkSec: 40,
    defaultRestSec: 15,
    cues: [
      'Soften your knees and stand tall.',
      'Push your hips back, keeping shins nearly vertical.',
      'Squeeze your glutes to rise.',
    ],
    easier: 'Stand a few inches from a wall and tap it with your hips.',
    cameraPreset: 'side',
    cycleSec: 4,
    previewPhase: 0.5,
    frameHeight: 1.8,
  },
]
