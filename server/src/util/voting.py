import bisect
import statistics

from extensions import db
from models.ascent import Ascent
from models.line import Line
from models.scale import Scale


def update_grades_and_rating(line_id: str):
    """
    Given a line id, processes all the data from ascents to update line grade and rating
    """
    ascents = Ascent.query.filter(Ascent.line_id == line_id).all()
    line = Line.find_by_id(line_id)
    if len(ascents) > 0:
        scale = Scale.query.filter_by(type=line.type, name=line.grade_scale).first()
        all_grades = sorted([g["value"] for g in scale.grades])
        # hard and soft ratings get values 40% on the way to the next grade
        soft_vals = {
            g: g + (g2 - g) * 0.4 for g, g2 in zip(all_grades, [all_grades[0] - 1] + all_grades)
        }  # zip() truncates to length of shortest iterable
        hard_vals = {g: g + (g2 - g) * 0.4 for g, g2 in zip(all_grades, all_grades[1:] + [all_grades[-1] + 1])}

        def get_ascent_grade(a: Ascent):
            if a.soft:
                return soft_vals[a.grade_value]
            if a.hard:
                return hard_vals[a.grade_value]
            return a.grade_value

        # Ungraded ticks (grade value 0) must not pull the community grade.
        graded_ascents = [ascent for ascent in ascents if ascent.grade_value != 0]
        if graded_ascents:
            grades = list(map(get_ascent_grade, graded_ascents))
            mean_grade = statistics.mean(grades)

            # Round to nearest
            lower_grade_index = bisect.bisect_left(all_grades, mean_grade)
            if lower_grade_index > len(all_grades) - 1:
                lower_grade_index = len(all_grades) - 1
            candidate1 = all_grades[lower_grade_index]
            if candidate1 <= mean_grade:
                candidate2 = all_grades[
                    lower_grade_index + 1 if lower_grade_index + 1 < len(all_grades) else len(all_grades) - 1
                ]
            else:
                candidate2 = all_grades[lower_grade_index - 1 if lower_grade_index - 1 >= 0 else 0]
            if abs(mean_grade - candidate1) < abs(mean_grade - candidate2):
                line.user_grade_value = candidate1
            else:
                line.user_grade_value = candidate2
        else:
            line.user_grade_value = line.author_grade_value

        # Only 1-5 star ratings count, so a stray stored value can't skew or break the average.
        ratings = [ascent.rating for ascent in ascents if ascent.rating is not None and 1 <= ascent.rating <= 5]
        line.user_rating = round(statistics.mean(ratings)) if ratings else line.author_rating

        db.session.add(line)
        db.session.commit()
    else:
        line.user_grade_value = line.author_grade_value
        line.user_rating = line.author_rating
        db.session.add(line)
        db.session.commit()
